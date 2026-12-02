/**
 * lib/csrf.ts
 * Vérification de l'origine des requêtes de mutation — defense-in-depth
 * en complément du cookie SameSite=Lax de NextAuth.
 */
import { NextRequest } from 'next/server';

export function verifyOrigin(req: NextRequest): boolean {
    const origin = req.headers.get('origin');
    const allowed = process.env.NEXTAUTH_URL ?? 'http://localhost:3000';
    return origin === allowed;
}