/**
 * lib/auth.ts — callbacks JWT/session (propagation du rôle), cookie de
 * session et requireAdmin.
 */
jest.mock('next-auth', () => ({
  ...jest.requireActual('next-auth'),
  getServerSession: jest.fn(),
}));
jest.mock('@/lib/prisma', () => ({ prisma: {} }));

import { getServerSession } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import type { Session, User } from 'next-auth';
import { authOptions, requireAdmin } from '@/lib/auth';

const jwtCb = authOptions.callbacks!.jwt! as unknown as (a: { token: JWT; user?: User }) => Promise<JWT>;
const sessionCb = authOptions.callbacks!.session! as unknown as (a: { session: Session; token: JWT }) => Promise<Session>;

describe('callbacks', () => {
  it('jwt : copie id et rôle à la connexion', async () => {
    const token = await jwtCb({ token: { sub: 'u1' }, user: { id: 'u1', role: 'ANALYSTE' } as unknown as User });
    expect(token).toMatchObject({ id: 'u1', role: 'ANALYSTE' });
  });

  it('jwt : conserve le token existant sur les requêtes suivantes (pas d\'escalade)', async () => {
    const token = await jwtCb({ token: { sub: 'u1', id: 'u1', role: 'EMPLOYE' } });
    expect(token.role).toBe('EMPLOYE');
  });

  it('session : expose id et rôle issus du token signé', async () => {
    const s = await sessionCb({ session: { user: { name: 'A' }, expires: 'x' } as Session, token: { id: 'u1', role: 'ADMIN' } });
    expect(s.user).toMatchObject({ id: 'u1', role: 'ADMIN' });
  });
});

describe('configuration du cookie de session', () => {
  it('NEXTAUTH_URL en https (setup de test) → cookie __Secure-, httpOnly, secure', () => {
    const c = authOptions.cookies!.sessionToken!;
    expect(c.name).toBe('__Secure-next-auth.session-token');
    expect(c.options).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax' });
  });

  it('session JWT de 8 h, page de connexion /login', () => {
    expect(authOptions.session).toMatchObject({ strategy: 'jwt', maxAge: 8 * 3600 });
    expect(authOptions.pages).toMatchObject({ signIn: '/login', error: '/login' });
  });
});

describe('requireAdmin', () => {
  const mock = getServerSession as jest.Mock;
  it('renvoie la session ADMIN', async () => {
    mock.mockResolvedValue({ user: { role: 'ADMIN' } });
    await expect(requireAdmin()).resolves.toEqual({ user: { role: 'ADMIN' } });
  });
  it.each([null, { user: { role: 'ANALYSTE' } }, { user: { role: 'EMPLOYE' } }])('refuse %j', async (s) => {
    mock.mockResolvedValue(s);
    await expect(requireAdmin()).rejects.toThrow('rôle ADMIN requis');
  });
});
