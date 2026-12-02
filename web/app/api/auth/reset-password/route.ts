/**
 * app/api/auth/reset-password/route.ts
 * Validation du code et mise à jour du mot de passe :
 *  1. Vérifie l'utilisateur par email
 *  2. Valide le code OTP (hash, expiration, tentatives)
 *  3. Si valide → chiffre le nouveau mot de passe avec bcrypt
 *  4. Réinitialise le compteur d'échecs et déverrouille le compte
 *
 * POST /api/auth/reset-password
 * Body: { email: string, code: string, newPassword: string }
 */
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { validateOtpCode } from '@/lib/otp';

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  const { email, code, newPassword } = body as {
    email?: string;
    code?: string;
    newPassword?: string;
  };

  if (!email || !code || !newPassword) {
    return NextResponse.json({ error: 'Tous les champs sont requis.' }, { status: 400 });
  }

  if (typeof newPassword !== 'string' || newPassword.length < 6) {
    return NextResponse.json({ error: 'Le nouveau mot de passe doit contenir au moins 6 caractères.' }, { status: 400 });
  }

  const normalizedEmail = email.toLowerCase().trim();
  const sanitizedCode = code.replace(/\D/g, '').slice(0, 6);

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (!user) {
    return NextResponse.json({ error: 'Utilisateur introuvable ou code expiré.' }, { status: 400 });
  }

  // Valider le code OTP
  const result = await validateOtpCode(user.id, sanitizedCode);

  if (!result.ok) {
    const errorMessages: Record<string, string> = {
      not_found: 'Aucun code de réinitialisation actif. Effectuez une nouvelle demande.',
      expired:   'Le code a expiré. Demandez un nouveau code.',
      used:      'Ce code a déjà été utilisé.',
      max_attempts: 'Trop de tentatives échouées. Demandez un nouveau code.',
      invalid:   'Code incorrect.',
    };

    return NextResponse.json(
      { error: errorMessages[result.reason] ?? 'Code invalide.' },
      { status: 400 },
    );
  }

  // Hacher le nouveau mot de passe
  const newPasswordHash = await bcrypt.hash(newPassword, 12);

  // Mettre à jour l'utilisateur en BDD
  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: newPasswordHash,
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });

  return NextResponse.json({
    ok: true,
    message: 'Votre mot de passe a été réinitialisé avec succès ! Vous pouvez maintenant vous connecter.',
  });
}
