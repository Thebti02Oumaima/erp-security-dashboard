/**
 * lib/errors.ts
 * Gestion d'erreur centralisée : ne jamais exposer stack trace, requête SQL,
 * ou chemin de fichier au client. Log complet côté serveur uniquement.
 */
import { NextResponse } from 'next/server';
import { logger } from '@/lib/logger';

export function handleApiError(error: unknown, correlationId: string) {
    logger.error('api_error', { correlationId, error: error instanceof Error ? error.stack : String(error) });

    // Message générique côté client — jamais error.message brut (peut contenir des détails Prisma/SQL)
    return NextResponse.json(
        { error: 'Une erreur est survenue. Contactez le support avec cet identifiant.', correlationId },
        { status: 500 }
    );
}