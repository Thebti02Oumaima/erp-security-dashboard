/**
 * lib/secret-compare.ts
 * Comparaison de secrets partagés en temps constant (webhooks n8n, clé
 * d'API interne). Évite qu'un attaquant devine un secret octet par octet
 * en mesurant le temps de réponse d'une comparaison `===`.
 */
import crypto from 'crypto';

/**
 * Retourne true si `received` correspond exactement à `expected`.
 * Un secret attendu absent ou vide refuse TOUJOURS l'accès (fail-closed).
 */
export function safeSecretEquals(received: string | null | undefined, expected: string | null | undefined): boolean {
  if (!expected || typeof received !== 'string' || received.length === 0) return false;
  // Hachage préalable : longueur fixe (timingSafeEqual exige des tailles égales)
  // et aucune fuite de la longueur du secret attendu.
  const a = crypto.createHash('sha256').update(received, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}
