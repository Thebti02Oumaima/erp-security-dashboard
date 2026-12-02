/**
 * lib/rate-limit.ts et lib/csrf.ts
 */
import { NextRequest } from 'next/server';

type RateLimitModule = typeof import('@/lib/rate-limit');

/** Recharge le module (MAX_REQUESTS est lu à l'import) avec une limite donnée */
function loadRateLimit(max: number): RateLimitModule {
  process.env.RATE_LIMIT_MAX = String(max);
  let mod!: RateLimitModule;
  jest.isolateModules(() => {
    mod = jest.requireActual('@/lib/rate-limit');
  });
  return mod;
}

afterEach(() => {
  jest.useRealTimers();
  delete process.env.RATE_LIMIT_MAX;
});

describe('rateLimit', () => {
  it('autorise MAX requêtes puis bloque, avec un compteur « remaining » exact', () => {
    const { rateLimit } = loadRateLimit(3);
    expect(rateLimit('1.1.1.1')).toMatchObject({ success: true, remaining: 2 });
    expect(rateLimit('1.1.1.1')).toMatchObject({ success: true, remaining: 1 });
    expect(rateLimit('1.1.1.1')).toMatchObject({ success: true, remaining: 0 });
    expect(rateLimit('1.1.1.1')).toMatchObject({ success: false, remaining: 0 });
  });

  it('compte chaque IP séparément', () => {
    const { rateLimit } = loadRateLimit(1);
    expect(rateLimit('10.0.0.1').success).toBe(true);
    expect(rateLimit('10.0.0.1').success).toBe(false);
    expect(rateLimit('10.0.0.2').success).toBe(true);
  });

  it('réinitialise après la fenêtre d\'une minute', () => {
    jest.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
    const { rateLimit } = loadRateLimit(1);
    expect(rateLimit('9.9.9.9').success).toBe(true);
    expect(rateLimit('9.9.9.9').success).toBe(false);
    jest.setSystemTime(new Date('2026-01-01T00:01:00.001Z'));
    expect(rateLimit('9.9.9.9').success).toBe(true);
  });

  it('valeur par défaut : 60 requêtes/minute', () => {
    delete process.env.RATE_LIMIT_MAX;
    let mod!: RateLimitModule;
    jest.isolateModules(() => {
      mod = jest.requireActual('@/lib/rate-limit');
    });
    for (let i = 0; i < 60; i++) expect(mod.rateLimit('8.8.8.8').success).toBe(true);
    expect(mod.rateLimit('8.8.8.8').success).toBe(false);
  });
});

describe('getClientIp', () => {
  const { getClientIp } = jest.requireActual('@/lib/rate-limit') as RateLimitModule;
  const req = (headers: Record<string, string>) => new Request('https://localhost/', { headers });

  it('prend la première IP de X-Forwarded-For (posée par Caddy)', () => {
    expect(getClientIp(req({ 'x-forwarded-for': ' 203.0.113.7 , 10.0.0.1' }))).toBe('203.0.113.7');
  });
  it('repli sur X-Real-IP', () => {
    expect(getClientIp(req({ 'x-real-ip': '198.51.100.2' }))).toBe('198.51.100.2');
  });
  it('repli sur 127.0.0.1', () => {
    expect(getClientIp(req({}))).toBe('127.0.0.1');
  });
});

describe('verifyOrigin (CSRF)', () => {
  const { verifyOrigin } = jest.requireActual('@/lib/csrf') as typeof import('@/lib/csrf');
  const req = (origin?: string) =>
    new NextRequest('https://localhost/api/x', { method: 'POST', headers: origin ? { origin } : {} });

  it('accepte l\'origine égale à NEXTAUTH_URL (lue à l\'exécution)', () => {
    process.env.NEXTAUTH_URL = 'https://localhost';
    expect(verifyOrigin(req('https://localhost'))).toBe(true);
  });

  it.each([
    ['absente', undefined],
    ['autre site', 'https://evil.example'],
    ['même hôte en http', 'http://localhost'],
    ['sous-domaine', 'https://n8n.localhost'],
    ['préfixe trompeur', 'https://localhost.evil.example'],
  ])('refuse une origine %s', (_label, origin) => {
    process.env.NEXTAUTH_URL = 'https://localhost';
    expect(verifyOrigin(req(origin))).toBe(false);
  });

  it('suit NEXTAUTH_URL modifié à l\'exécution (pas figé au build)', () => {
    process.env.NEXTAUTH_URL = 'https://erp.example.com';
    expect(verifyOrigin(req('https://erp.example.com'))).toBe(true);
    expect(verifyOrigin(req('https://localhost'))).toBe(false);
    process.env.NEXTAUTH_URL = 'https://localhost';
  });

  it('valeur par défaut http://localhost:3000 si NEXTAUTH_URL absent', () => {
    const saved = process.env.NEXTAUTH_URL;
    delete process.env.NEXTAUTH_URL;
    try {
      expect(verifyOrigin(req('http://localhost:3000'))).toBe(true);
    } finally {
      process.env.NEXTAUTH_URL = saved;
    }
  });
});
