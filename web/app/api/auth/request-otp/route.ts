/**
 * app/api/auth/request-otp/route.ts
 * Étape 1 du flux MFA :
 *  1. Valide email + mot de passe
 *  2. Si OK → génère un OTP, l'envoie par email, stocke le userId
 *     dans un cookie httpOnly signé (5 min)
 *  3. Ne crée PAS de session NextAuth
 *
 * POST /api/auth/request-otp
 * Body: { email: string, password: string }
 */
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { createOtpForUser } from '@/lib/otp';
import { sendOtpEmail } from '@/lib/mailer';
import { maskEmail, resolveOtpRecipient } from '@/lib/otp-recipient';

// Hash bidon — même durée de réponse si l'email n'existe pas.
// Il DOIT avoir le même coût bcrypt que les vrais hashs (12 : seed,
// /api/admin/users, reset-password) : l'ancien hash de coût 10 répondait
// ~3x plus vite pour un email inconnu (énumération de comptes par le temps).
const BCRYPT_COST = 12;
let dummyHash: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  dummyHash ??= bcrypt.hash(crypto.randomBytes(32).toString('hex'), BCRYPT_COST);
  return dummyHash;
}

// Cookie httpOnly pour transporter le userId en attente de vérification OTP
const PENDING_COOKIE = 'secu_erp_pending_otp';
const COOKIE_MAX_AGE = 5 * 60; // 5 minutes en secondes

// Verrouillage du compte : 5 échecs consécutifs → 15 minutes
const MAX_FAILED_LOGINS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

function signUserId(userId: string): string {
  const secret = process.env.NEXTAUTH_SECRET!;
  const hmac = crypto.createHmac('sha256', secret).update(userId).digest('hex');
  return `${userId}.${hmac}`;
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  const { email, password } = body as { email?: string; password?: string };

  if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
    return NextResponse.json({ error: 'Email et mot de passe requis.' }, { status: 400 });
  }

  // Rechercher l'utilisateur (toujours comparer un hash pour éviter timing attack)
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase().trim() },
    include: { role: true },
  });

  // Anti brute-force : compte verrouillé ?
  const now = new Date();
  if (user?.lockedUntil && user.lockedUntil > now) {
    return NextResponse.json(
      { error: 'Compte temporairement verrouillé. Réessayez dans quelques minutes.' },
      { status: 429 },
    );
  }
  // Verrou expiré : on repart de zéro (sinon le 1er échec suivant reverrouille
  // immédiatement, le compteur étant resté à 5).
  const lockExpired = Boolean(user?.lockedUntil && user.lockedUntil <= now);

  // Vérification du mot de passe (toujours exécutée, même si user = null)
  const isValid = await bcrypt.compare(password, user?.passwordHash ?? (await getDummyHash()));

  if (!user || !isValid) {
    // Incrémenter le compteur d'échecs si l'utilisateur existe
    if (user) {
      const newCount = (lockExpired ? 0 : user.failedLoginAttempts) + 1;
      const shouldLock = newCount >= MAX_FAILED_LOGINS;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: newCount,
          lockedUntil: shouldLock
            ? new Date(Date.now() + LOCK_DURATION_MS)
            : lockExpired ? null : undefined,
        },
      });
    }
    // Message générique intentionnel (anti-énumération)
    return NextResponse.json(
      { error: 'Email ou mot de passe incorrect.' },
      { status: 401 },
    );
  }

  // Générer et envoyer l'OTP
  let otpCode: string;
  try {
    otpCode = await createOtpForUser(user.id);
  } catch {
    return NextResponse.json(
      { error: 'Impossible de générer le code OTP. Réessayez.' },
      { status: 500 },
    );
  }

  try {
    await sendOtpEmail(user.email, otpCode);
  } catch (err) {
    // Jamais de code OTP dans les logs : on journalise uniquement l'erreur SMTP.
    console.error('[OTP] Échec SMTP lors de l\'envoi du code :', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Impossible d'envoyer le code de vérification. Réessayez plus tard." },
      { status: 503 },
    );
  }

  // Stocker le userId signé dans un cookie httpOnly sécurisé
  const signedValue = signUserId(user.id);
  // Destination réelle de l'OTP, masquée (ex. t***a@gmail.com) : affichée par
  // l'écran de vérification. Renvoyée seulement après un mot de passe correct.
  const res = NextResponse.json({
    ok: true,
    email: user.email,
    destination: maskEmail(resolveOtpRecipient(user.email).to),
  });

  res.cookies.set(PENDING_COOKIE, signedValue, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: COOKIE_MAX_AGE,
    path: '/',
  });

  return res;
}
