/**
 * app/api/auth/verify-otp/route.ts
 * Étape 2 du flux MFA :
 *  1. Lit le userId depuis le cookie httpOnly signé
 *  2. Valide le code OTP (hash, expiration, tentatives)
 *  3. Si OK → génère un token éphémère signé (30s) pour NextAuth
 *  4. Le client appelle signIn('credentials', { mode:'otp-verified', userId, token })
 *
 * POST /api/auth/verify-otp
 * Body: { code: string }
 *
 * POST /api/auth/verify-otp/resend   (action=resend)
 * Renvoi d'un nouvel OTP (limité dans le temps côté client)
 */
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { createOtpForUser, generateVerifiedToken, OTP_MAX_ATTEMPTS, validateOtpCode } from '@/lib/otp';
import { sendOtpEmail } from '@/lib/mailer';

const PENDING_COOKIE = 'secu_erp_pending_otp';

function verifySignedUserId(value: string): string | null {
  const secret = process.env.NEXTAUTH_SECRET!;
  const dotIdx = value.lastIndexOf('.');
  if (dotIdx === -1) return null;
  const userId = value.slice(0, dotIdx);
  const sig = value.slice(dotIdx + 1);
  const expected = crypto.createHmac('sha256', secret).update(userId).digest('hex');
  try {
    const match = crypto.timingSafeEqual(
      Buffer.from(sig, 'hex'),
      Buffer.from(expected, 'hex'),
    );
    return match ? userId : null;
  } catch {
    return null;
  }
}

function clearPendingCookie(res: NextResponse) {
  res.cookies.set(PENDING_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 0,
    path: '/',
  });
}

// ── POST /api/auth/verify-otp ─────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const cookieValue = req.cookies.get(PENDING_COOKIE)?.value;
  if (!cookieValue) {
    return NextResponse.json(
      { error: 'Session de vérification expirée. Reconnectez-vous.' },
      { status: 401 },
    );
  }

  const userId = verifySignedUserId(cookieValue);
  if (!userId) {
    return NextResponse.json({ error: 'Cookie invalide.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  const { code, action } = body as { code?: string; action?: string };

  // ── Renvoi d'un nouveau code ──
  if (action === 'resend') {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return NextResponse.json({ error: 'Utilisateur introuvable.' }, { status: 404 });
    }

    let newCode: string;
    try {
      newCode = await createOtpForUser(userId);
      await sendOtpEmail(user.email, newCode);
    } catch (err) {
      console.error('[OTP] Échec renvoi :', err instanceof Error ? err.message : err);
      return NextResponse.json(
        { error: "Impossible de renvoyer l'email OTP." },
        { status: 503 },
      );
    }

    return NextResponse.json({ ok: true, message: 'Nouveau code envoyé.' });
  }

  // ── Validation du code ──
  if (!code || typeof code !== 'string') {
    return NextResponse.json({ error: 'Code OTP requis.' }, { status: 400 });
  }

  const sanitizedCode = code.replace(/\D/g, '').slice(0, 6);
  if (sanitizedCode.length !== 6) {
    return NextResponse.json({ error: 'Le code doit contenir exactement 6 chiffres.' }, { status: 400 });
  }

  const result = await validateOtpCode(userId, sanitizedCode);

  if (!result.ok) {
    const messages: Record<string, string> = {
      not_found: 'Aucun code en attente. Reconnectez-vous.',
      expired:   'Code expiré. Renvoyez un nouveau code.',
      used:      'Ce code a déjà été utilisé. Reconnectez-vous.',
      max_attempts: `Trop de tentatives (max ${OTP_MAX_ATTEMPTS}). Reconnectez-vous.`,
      invalid:   result.reason === 'invalid' && result.attemptsLeft !== undefined
        ? `Code incorrect. ${result.attemptsLeft} tentative(s) restante(s).`
        : 'Code incorrect.',
    };

    const statusCodes: Record<string, number> = {
      not_found: 401, expired: 401, used: 401, max_attempts: 429, invalid: 422,
    };

    const res = NextResponse.json(
      { error: messages[result.reason] ?? 'Code invalide.', reason: result.reason },
      { status: statusCodes[result.reason] ?? 422 },
    );

    // Nettoyer le cookie si la session ne peut plus être récupérée
    if (['not_found', 'used', 'max_attempts'].includes(result.reason)) {
      clearPendingCookie(res);
    }
    return res;
  }

  // ── OTP valide → générer le token éphémère pour NextAuth ──
  const verifiedToken = generateVerifiedToken(userId);

  // Réinitialiser le compteur d'échecs
  await prisma.user.update({
    where: { id: userId },
    data: {
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: new Date(),
    },
  });

  // Nettoyer le cookie de session temporaire
  const res = NextResponse.json({ ok: true, userId, verifiedToken });
  clearPendingCookie(res);
  return res;
}
