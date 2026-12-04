/**
 * lib/otp.ts
 * Génération, hachage et validation des codes OTP à usage unique.
 *
 * Sécurité :
 *  - Code crypto-random 6 chiffres (via crypto.randomBytes)
 *  - Stocké uniquement sous forme de hash bcrypt
 *  - Expire après 5 minutes
 *  - Maximum 5 tentatives (compte bloqué ensuite)
 *  - Invalidé après premier usage réussi
 *  - Nettoyage des anciens codes à chaque nouvelle génération
 */
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from './prisma';

const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
export const OTP_MAX_ATTEMPTS = 5;

// ── Génération ────────────────────────────────

/**
 * Génère un code OTP à 6 chiffres cryptographiquement sécurisé.
 * crypto.randomInt applique un échantillonnage par rejet : distribution
 * uniforme sur [100000, 999999], sans biais de modulo (l'ancienne boucle
 * `% range` ne rejetait jamais aucune valeur et restait biaisée).
 */
export function generateOtpCode(): string {
  return crypto.randomInt(100_000, 1_000_000).toString();
}

// ── Persistance ───────────────────────────────

/**
 * Crée un nouvel OTP pour l'utilisateur.
 * Supprime d'abord tous ses anciens codes pour éviter l'accumulation.
 * Retourne le code en clair — ne jamais le loguer ni le stocker.
 */
export async function createOtpForUser(userId: string): Promise<string> {
  // Nettoyage des anciens codes (utilisés ou non)
  await prisma.otpCode.deleteMany({ where: { userId } });

  const code = generateOtpCode();
  const codeHash = await bcrypt.hash(code, 10);
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS);

  await prisma.otpCode.create({
    data: { userId, codeHash, expiresAt },
  });

  return code; // code en clair → transmis uniquement par email
}

// ── Validation ────────────────────────────────

export type OtpValidationResult =
  | { ok: true }
  | { ok: false; reason: 'not_found' | 'expired' | 'used' | 'max_attempts' | 'invalid'; attemptsLeft?: number };

/**
 * Valide un code OTP pour un utilisateur donné.
 * Incrémente le compteur AVANT la vérification cryptographique
 * pour éviter les attaques de concurrence.
 */
export async function validateOtpCode(
  userId: string,
  code: string,
): Promise<OtpValidationResult> {
  const otp = await prisma.otpCode.findFirst({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });

  if (!otp)                    return { ok: false, reason: 'not_found' };
  if (otp.used)                return { ok: false, reason: 'used' };
  if (otp.expiresAt < new Date()) return { ok: false, reason: 'expired' };
  if (otp.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, reason: 'max_attempts' };

  // Incrémenter AVANT la vérification (évite la concurrence)
  const updated = await prisma.otpCode.update({
    where: { id: otp.id },
    data: { attempts: { increment: 1 } },
  });

  const isValid = await bcrypt.compare(code, otp.codeHash);

  if (!isValid) {
    const attemptsLeft = OTP_MAX_ATTEMPTS - updated.attempts;
    return { ok: false, reason: 'invalid', attemptsLeft: Math.max(0, attemptsLeft) };
  }

  // Invalider le code après usage réussi
  await prisma.otpCode.update({
    where: { id: otp.id },
    data: { used: true },
  });

  return { ok: true };
}

// ── Token de session post-OTP ─────────────────

const TOKEN_WINDOW_MS = 30_000; // fenêtre de 30 secondes

/**
 * Génère un token HMAC éphémère (valable ~30s) pour permettre
 * à NextAuth de créer la session sans re-vérifier le mot de passe.
 */
export function generateVerifiedToken(userId: string): string {
  const secret = process.env.NEXTAUTH_SECRET!;
  const window = Math.floor(Date.now() / TOKEN_WINDOW_MS);
  return crypto
    .createHmac('sha256', secret)
    .update(`${userId}:${window}`)
    .digest('hex');
}

/**
 * Vérifie un token éphémère (fenêtre courante ou précédente).
 */
export function verifyVerifiedToken(userId: string, token: string): boolean {
  const secret = process.env.NEXTAUTH_SECRET!;

  // Garde-fou : un token malformé (longueur/hex invalide) ferait échouer
  // timingSafeEqual avec une exception de taille — rejet propre en 401.
  if (typeof token !== 'string' || !/^[0-9a-fA-F]{64}$/.test(token)) {
    return false;
  }

  const now = Math.floor(Date.now() / TOKEN_WINDOW_MS);

  for (const w of [now, now - 1]) {
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${userId}:${w}`)
      .digest('hex');
    if (crypto.timingSafeEqual(Uint8Array.from(Buffer.from(token, 'hex')), Uint8Array.from(Buffer.from(expected, 'hex')))) {
      return true;
    }
  }
  return false;
}
