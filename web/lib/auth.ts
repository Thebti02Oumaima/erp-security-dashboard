/**
 * lib/auth.ts
 * Configuration NextAuth : deux providers d'authentification.
 *
 * Flux MFA OTP en deux étapes :
 *
 *  Étape 1 — POST /api/auth/request-otp
 *    → valide email + mot de passe
 *    → génère et envoie l'OTP par email
 *    → stocke userId dans cookie httpOnly signé (5 min)
 *
 *  Étape 2 — POST /api/auth/verify-otp
 *    → valide le code OTP
 *    → génère un token éphémère signé (30 s)
 *    → le client appelle signIn('credentials', { mode:'otp-verified', ... })
 *    → ce provider crée la session NextAuth définitive
 *
 * Sécurité :
 *  - Hash bcrypt sur OTP (jamais stocké en clair)
 *  - Token post-OTP HMAC-SHA256, fenêtre de 30 s, usage unique non-DB
 *  - Messages d'erreur génériques (anti-énumération)
 *  - Verrouillage de compte après 5 échecs (15 min)
 *  - Constante de temps sur les comparaisons sensibles
 */
import { NextAuthOptions, getServerSession } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import { prisma } from '@/lib/prisma';
import { verifyVerifiedToken } from '@/lib/otp';
import type { SessionUser, UserRole } from '@/types';

// Le cookie __Secure- et le flag "secure" exigent une vraie connexion HTTPS.
// On se base sur NEXTAUTH_URL (pas NODE_ENV) pour distinguer local (http)
// et production (https) de façon fiable, quel que soit le mode de build.
const estHttps = process.env.NEXTAUTH_URL?.startsWith('https://') ?? false;

export const authOptions: NextAuthOptions = {
  session: {
    strategy: 'jwt',
    maxAge: 8 * 60 * 60, // 8 heures
  },

  cookies: {
    sessionToken: {
      name: estHttps ? `__Secure-next-auth.session-token` : `next-auth.session-token`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: estHttps,
      },
    },
  },

  pages: {
    signIn: '/login',
    error: '/login',
  },

  providers: [
    /**
     * Provider "otp-verified"
     * Utilisé UNIQUEMENT après une vérification OTP réussie.
     * Reçoit { mode: 'otp-verified', userId, verifiedToken }.
     * Vérifie le token HMAC éphémère puis retourne l'utilisateur.
     */
    CredentialsProvider({
      id: 'otp-verified',
      name: 'OTP Verified',
      credentials: {
        userId: { label: 'User ID', type: 'text' },
        verifiedToken: { label: 'Verified Token', type: 'text' },
      },

      async authorize(credentials) {
        if (!credentials?.userId || !credentials?.verifiedToken) {
          throw new Error('Paramètres manquants.');
        }

        // Vérifier le token HMAC éphémère (30 s)
        const isTokenValid = verifyVerifiedToken(
          credentials.userId,
          credentials.verifiedToken,
        );
        if (!isTokenValid) {
          throw new Error('Token de vérification invalide ou expiré. Recommencez la connexion.');
        }

        // Charger l'utilisateur en base
        const user = await prisma.user.findUnique({
          where: { id: credentials.userId },
          include: { role: true },
        });

        if (!user) {
          throw new Error('Utilisateur introuvable.');
        }

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role.name as UserRole,
        };
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user as SessionUser).role;
      }
      return token;
    },

    async session({ session, token }) {
      if (token && session.user) {
        (session.user as SessionUser).id = token.id as string;
        (session.user as SessionUser).role = token.role as UserRole;
      }
      return session;
    },
  },
};

/** Helper côté serveur pour obtenir la session courante */
export const getSession = () => getServerSession(authOptions);

/** Vérifie que l'utilisateur est Admin (lance une erreur sinon) */
export async function requireAdmin() {
  const session = await getSession();
  if (!session || (session.user as SessionUser).role !== 'ADMIN') {
    throw new Error('Accès refusé : rôle ADMIN requis.');
  }
  return session;
}