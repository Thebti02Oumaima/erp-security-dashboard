/**
 * middleware.ts + lib/route-access.ts — authentification et rôles.
 * withAuth (next-auth) est remplacé par une fonction identité qui expose la
 * fonction middleware et ses callbacks, pour les appeler directement.
 */
jest.mock('next-auth/middleware', () => ({
  withAuth: (fn: unknown, options: unknown) => Object.assign(fn as object, { options }),
}));

import middleware from '@/middleware';
import { NextRequest } from 'next/server';
import { decideRoleAccess, isAuthorized, isPublicPath } from '@/lib/route-access';

type MiddlewareFn = ((req: unknown) => Response) & {
  options: { callbacks: { authorized: (a: { token: unknown; req: NextRequest }) => boolean } };
};
const mw = middleware as unknown as MiddlewareFn;

function call(path: string, role?: string, headers: Record<string, string> = {}) {
  const req = Object.assign(new NextRequest(`https://localhost${path}`, { headers }), {
    nextauth: { token: role ? { role } : null },
  });
  return mw(req);
}
const authorized = (path: string, token: unknown, headers: Record<string, string> = {}) =>
  mw.options.callbacks.authorized({ token, req: new NextRequest(`https://localhost${path}`, { headers }) });

describe('authorized — session requise', () => {
  it.each(['/dashboard', '/logs', '/alerts', '/ai-analysis', '/profile', '/settings', '/api/logs', '/api/admin/users'])(
    '%s sans session → refusé (redirection /login par next-auth)',
    (p) => expect(authorized(p, null)).toBe(false),
  );

  it.each(['/login', '/verify-otp', '/forgot-password', '/api/auth/request-otp', '/api/auth/session', '/api/health', '/api/webhooks/alerts'])(
    '%s est public',
    (p) => expect(authorized(p, null)).toBe(true),
  );

  it('un préfixe ressemblant n\'est pas public (/loginx, /api/healthz)', () => {
    expect(isPublicPath('/loginx')).toBe(false);
    expect(authorized('/api/healthz', null)).toBe(false);
  });

  it('avec session → autorisé', () => expect(authorized('/dashboard', { role: 'EMPLOYE' })).toBe(true));

  it('clé interne : laisse passer /api/ai/analyze (vérifiée par la route), rien d\'autre', () => {
    const h = { 'x-internal-api-key': 'n-importe-quoi' };
    expect(authorized('/api/ai/analyze', null, h)).toBe(true);
    expect(authorized('/api/logs', null, h)).toBe(false);
    expect(authorized('/api/admin/users', null, h)).toBe(false);
  });
});

describe('middleware — rôles', () => {
  it.each(['ANALYSTE', 'EMPLOYE'])('%s sur /api/admin/users → 403 JSON', async (role) => {
    const res = call('/api/admin/users', role);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Accès refusé : rôle ADMIN requis' });
  });

  it.each(['ANALYSTE', 'EMPLOYE'])('%s sur la page /settings → redirection /dashboard', (role) => {
    const res = call('/settings', role);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://localhost/dashboard');
  });

  it('ADMIN accède à /settings et /api/admin', () => {
    expect(call('/settings', 'ADMIN').status).toBe(200);
    expect(call('/api/admin/users', 'ADMIN').status).toBe(200);
  });

  it('ANALYSTE accède aux pages SOC', () => {
    for (const p of ['/dashboard', '/alerts', '/logs', '/ai-analysis']) expect(call(p, 'ANALYSTE').status).toBe(200);
  });

  it('propage ou génère un x-correlation-id', () => {
    expect(call('/dashboard', 'ADMIN', { 'x-correlation-id': 'abc' }).headers.get('x-correlation-id')).toBe('abc');
    expect(call('/dashboard', 'ADMIN').headers.get('x-correlation-id')).toMatch(/^[0-9a-f-]{36}$/);
    expect(call('/api/admin/users', 'EMPLOYE').headers.get('x-correlation-id')).toBeTruthy();
  });
});

describe('route-access (fonctions pures)', () => {
  it('webhooks : jamais bloqués par le rôle', () => {
    expect(decideRoleAccess('/api/webhooks/n8n', undefined)).toEqual({ action: 'next' });
  });
  it('/settings/xyz est aussi réservé ADMIN', () => {
    expect(decideRoleAccess('/settings/users', 'ANALYSTE')).toEqual({ action: 'redirect', to: '/dashboard' });
  });
  it('isAuthorized sans clé interne', () => {
    expect(isAuthorized('/api/ai/analyze', false)).toBe(false);
  });
});
