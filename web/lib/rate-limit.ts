/**
 * lib/rate-limit.ts
 * Rate limiting par IP — stockage en mémoire (suffisant pour démo/dev).
 * En production, remplacer par Redis (upstash/redis).
 */

interface RateLimitStore {
  count: number;
  resetAt: number;
}

const store = new Map<string, RateLimitStore>();

const MAX_REQUESTS = Number(process.env.RATE_LIMIT_MAX ?? 60);
const WINDOW_MS    = 60 * 1000; // 1 minute

export function rateLimit(ip: string): { success: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const key = ip;

  let entry = store.get(key);

  if (!entry || now > entry.resetAt) {
    entry = { count: 1, resetAt: now + WINDOW_MS };
    store.set(key, entry);
    return { success: true, remaining: MAX_REQUESTS - 1, resetAt: entry.resetAt };
  }

  entry.count++;

  if (entry.count > MAX_REQUESTS) {
    return { success: false, remaining: 0, resetAt: entry.resetAt };
  }

  return { success: true, remaining: MAX_REQUESTS - entry.count, resetAt: entry.resetAt };
}

/** Extrait l'IP réelle depuis les headers de la requête */
export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip') ?? '127.0.0.1';
}
