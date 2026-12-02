/**
 * lib/auth.test.ts
 * Tests unitaires du provider NextAuth « otp-verified » (lib/auth.ts).
 *
 * Le provider n'accepte que l'issue de la vérification OTP :
 *   { userId, verifiedToken }  →  session NextAuth définitive.
 *
 * Prisma est mocké : aucune vraie base de données n'est utilisée.
 * NEXTAUTH_SECRET est défini ici pour signer/valider les tokens HMAC éphémères.
 */
jest.mock('./prisma', () => ({
    prisma: {
        user: {
            findUnique: jest.fn(),
        },
    },
}));

import { prisma } from './prisma';
import { authOptions } from './auth';
import { generateVerifiedToken } from './otp';

const USER_ID = 'user-1';

/** Shape minimale du provider Credentials exposé par NextAuth */
interface OtpVerifiedProvider {
    options: {
        authorize: (credentials: Record<string, string> | undefined) => Promise<{
            id: string;
            name: string | null;
            email: string | null;
            role: string;
        }>;
    };
}

const provider = authOptions.providers[0] as unknown as OtpVerifiedProvider;
const authorize = (credentials: Record<string, string> | undefined) =>
    provider.options.authorize(credentials);

beforeAll(() => {
    process.env.NEXTAUTH_SECRET = 'test-secret-for-ci-only';
});

beforeEach(() => {
    jest.clearAllMocks();
});

function buildUser(overrides: Record<string, unknown> = {}) {
    return {
        id: USER_ID,
        name: 'Test User',
        email: 'test@example.com',
        role: { name: 'ANALYSTE' },
        ...overrides,
    };
}

describe('authorize — paramètres', () => {
    it('rejette si userId est absent', async () => {
        await expect(
            authorize({ verifiedToken: generateVerifiedToken(USER_ID) }),
        ).rejects.toThrow('Paramètres manquants.');
    });

    it('rejette si verifiedToken est absent', async () => {
        await expect(authorize({ userId: USER_ID })).rejects.toThrow('Paramètres manquants.');
    });
});

describe('authorize — token HMAC éphémère', () => {
    it('rejette un token signé pour un AUTRE utilisateur (non lié à la session)', async () => {
        const tokenAutreUser = generateVerifiedToken('user-2');

        await expect(
            authorize({ userId: USER_ID, verifiedToken: tokenAutreUser }),
        ).rejects.toThrow('Token de vérification invalide ou expiré. Recommencez la connexion.');
    });

    it('rejette un token malformé sans planter (anti-crash / timingSafeEqual)', async () => {
        await expect(
            authorize({ userId: USER_ID, verifiedToken: 'pas-un-token-hex' }),
        ).rejects.toThrow('Token de vérification invalide ou expiré. Recommencez la connexion.');
    });

    it('rejette un token vide', async () => {
        await expect(
            authorize({ userId: USER_ID, verifiedToken: '' }),
        ).rejects.toThrow('Paramètres manquants.');
    });

    it('rejette si l\'utilisateur n\'existe plus en base', async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(
            authorize({ userId: USER_ID, verifiedToken: generateVerifiedToken(USER_ID) }),
        ).rejects.toThrow('Utilisateur introuvable.');
    });
});

describe('authorize — succès', () => {
    it('crée la session quand le token est valide et l\'utilisateur existe', async () => {
        const user = buildUser();
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(user);

        const result = await authorize({
            userId: USER_ID,
            verifiedToken: generateVerifiedToken(USER_ID),
        });

        expect(result).toMatchObject({
            id: USER_ID,
            email: 'test@example.com',
            role: 'ANALYSTE',
        });
        // Vérifie que la bonne requête Prisma a été émise
        expect(prisma.user.findUnique).toHaveBeenCalledWith({
            where: { id: USER_ID },
            include: { role: true },
        });
    });

    it('porte le rôle ADMIN quand l\'utilisateur est administrateur', async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(
            buildUser({ role: { name: 'ADMIN' } }),
        );

        const result = await authorize({
            userId: USER_ID,
            verifiedToken: generateVerifiedToken(USER_ID),
        });

        expect(result.role).toBe('ADMIN');
    });
});
