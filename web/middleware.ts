/**
 * middleware.ts
 * Protège les routes du Dashboard (/dashboard, /logs, /alerts, /ai-analysis, etc.).
 * Routes publiques : /login, /verify-otp, /forgot-password, /api/auth, /api/health,
 * /api/webhooks (secret partagé). Règles détaillées : lib/route-access.ts.
 *
 * Génère aussi un correlation_id unique par requête, propagé via le header
 * x-correlation-id — repris ensuite par lib/logger.ts dans chaque route API
 * pour tracer une requête de bout en bout dans les logs.
 */
import { withAuth } from 'next-auth/middleware';
import { NextResponse } from 'next/server';
import { decideRoleAccess, isAuthorized } from '@/lib/route-access';

export default withAuth(
  function middleware(req) {
    const { pathname } = req.nextUrl;
    const token = req.nextauth.token;

    const correlationId = req.headers.get('x-correlation-id') ?? globalThis.crypto.randomUUID();

    const decision = decideRoleAccess(pathname, token?.role as string | undefined);

    let response: NextResponse;
    if (decision.action === 'forbidden') {
      response = NextResponse.json({ error: 'Accès refusé : rôle ADMIN requis' }, { status: 403 });
    } else if (decision.action === 'redirect') {
      response = NextResponse.redirect(new URL(decision.to, req.url));
    } else {
      response = NextResponse.next();
    }

    response.headers.set('x-correlation-id', correlationId);
    return response;
  },
  {
    callbacks: {
      authorized: ({ token, req }) =>
        isAuthorized(req.nextUrl.pathname, !!token, req.headers.has('x-internal-api-key')),
    },
  },
);

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.png$).*)',
  ],
};
