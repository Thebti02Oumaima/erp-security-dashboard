/**
 * app/api/auth/forgot-password/route.ts
 * Demande de réinitialisation de mot de passe :
 *  1. Vérifie si l'adresse email existe en base
 *  2. Si oui → génère un code OTP 6 chiffres et l'envoie par email
 *  3. Toujours répondre un succès générique pour éviter l'énumération d'emails
 *
 * POST /api/auth/forgot-password
 * Body: { email: string }
 */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createOtpForUser } from '@/lib/otp';
import { sendPasswordResetEmail } from '@/lib/mailer';

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  const { email } = body as { email?: string };

  if (!email || typeof email !== 'string' || !email.trim()) {
    return NextResponse.json({ error: 'Adresse email requise.' }, { status: 400 });
  }

  const normalizedEmail = email.toLowerCase().trim();

  // Chercher l'utilisateur
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (user) {
    try {
      const code = await createOtpForUser(user.id);
      await sendPasswordResetEmail(user.email, code);
    } catch (err) {
      console.error('[FORGOT PASSWORD] Erreur lors de l\'envoi :', err);
    }
  }

  // Toujours renvoyer un message générique (anti-énumération de comptes)
  return NextResponse.json({
    ok: true,
    message: 'Si cette adresse email correspond à un compte, un code de réinitialisation y a été envoyé.',
    email: normalizedEmail,
  });
}
