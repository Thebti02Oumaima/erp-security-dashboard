/**
 * lib/secret-compare.ts
 * Comparaison en temps constant de secrets MACHINE à haute entropie
 * (N8N_WEBHOOK_SECRET, AI_INTERNAL_API_KEY), générés aléatoirement.
 * Évite qu'un attaquant devine un secret octet par octet en mesurant le temps
 * de réponse d'une comparaison `===`.
 *
 * Ce n'est PAS un hachage de mot de passe : aucune empreinte n'est calculée ni
 * stockée. Les mots de passe utilisateurs et les codes OTP sont vérifiés
 * ailleurs avec bcrypt (fonction lente, salée).
 */
import { timingSafeEqual } from 'crypto';

/**
 * Retourne true si `received` correspond exactement (octet par octet, UTF-8)
 * à `expected`.
 * Fail-closed : un secret attendu absent ou vide, ou une valeur reçue absente,
 * vide ou non textuelle, refuse TOUJOURS l'accès.
 */
export function safeSecretEquals(received: string | null | undefined, expected: string | null | undefined): boolean {
  if (typeof expected !== 'string' || expected.length === 0) return false;
  if (typeof received !== 'string' || received.length === 0) return false;

  const receivedBytes = Buffer.from(received, 'utf8');
  const expectedBytes = Buffer.from(expected, 'utf8');

  // timingSafeEqual exige des tailles égales (sinon il lève une exception).
  // Longueurs différentes : comparaison factice de même coût, puis refus.
  // Seule la longueur peut transparaître, ce qui est sans intérêt pour un
  // secret aléatoire à haute entropie.
  if (receivedBytes.length !== expectedBytes.length) {
    timingSafeEqual(expectedBytes, expectedBytes);
    return false;
  }
  return timingSafeEqual(receivedBytes, expectedBytes);
}
