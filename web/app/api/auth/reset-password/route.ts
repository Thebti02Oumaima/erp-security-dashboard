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

// Réponse unique pour TOUT échec (compte inconnu, aucun code, code expiré,
// utilisé, faux ou trop de tentatives) : aucune énumération de comptes.
const ECHEC_GENERIQUE = 'Code invalide ou expiré. Effectuez une nouvelle demande de réinitialisation.';

// Hash bidon : un compte inconnu coûte une comparaison bcrypt comme un vrai
// code (coût 10, identique à lib/otp.ts) → pas d'énumération par le temps.
let dummyCodeHash: Promise<string> | null = null;
function getDummyCodeHash(): Promise<string> {
  dummyCodeHash ??= bcrypt.hash('000000', 10);
  return dummyCodeHash;
}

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
    await bcrypt.compare(sanitizedCode, await getDummyCodeHash());
    return NextResponse.json({ error: ECHEC_GENERIQUE }, { status: 400 });
  }

  // Valider le code OTP
  const result = await validateOtpCode(user.id, sanitizedCode);

  if (!result.ok) {
    return NextResponse.json(
      { error: ECHEC_GENERIQUE },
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
