/**
 * lib/route-access.ts
 * Règles d'accès aux routes, sans dépendance à Next.js (testables unitairement).
 * Utilisées par middleware.ts ; les routes API revérifient toujours la session
 * et le rôle côté serveur (defense-in-depth).
 */

/** Routes accessibles sans session NextAuth */
export const PUBLIC_PATHS = [
  '/login',
  '/verify-otp',
  '/forgot-password',
  '/api/auth',
  '/api/health',
  '/api/webhooks', // authentifiées par secret partagé dans la route
] as const;

/** Préfixes réservés au rôle ADMIN */
export const ADMIN_PATHS = ['/api/admin', '/settings'] as const;

/** Route acceptant aussi une clé interne machine-à-machine (n8n) */
export const INTERNAL_KEY_PATHS = ['/api/ai/analyze'] as const;

function matches(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function isPublicPath(pathname: string): boolean {
  return matches(pathname, PUBLIC_PATHS);
}

export function isAdminPath(pathname: string): boolean {
  return matches(pathname, ADMIN_PATHS);
}

export function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

/**
 * Le middleware laisse-t-il passer la requête vers la route ?
 * (étape « authorized » de next-auth : absence de token → redirection /login)
 */
export function isAuthorized(pathname: string, hasToken: boolean, hasInternalKey = false): boolean {
  if (isPublicPath(pathname)) return true;
  // La clé n'est PAS validée ici : la route la compare en temps constant.
  if (hasInternalKey && matches(pathname, INTERNAL_KEY_PATHS)) return true;
  return hasToken;
}

export type AccessDecision =
  | { action: 'next' }
  | { action: 'forbidden' }          // API : 403 JSON
  | { action: 'redirect'; to: string }; // page : redirection

/** Décision fondée sur le rôle, une fois l'utilisateur authentifié */
export function decideRoleAccess(pathname: string, role: string | undefined): AccessDecision {
  if (pathname.startsWith('/api/webhooks')) return { action: 'next' };
  if (isAdminPath(pathname) && role !== 'ADMIN') {
    return isApiPath(pathname) ? { action: 'forbidden' } : { action: 'redirect', to: '/dashboard' };
  }
  return { action: 'next' };
}
