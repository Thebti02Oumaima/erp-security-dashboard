/**
 * app/api/settings/test-ai/route.ts
 * POST — Teste la connexion et le bon fonctionnement du moteur d'analyse IA sélectionné.
 */
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { testAIProviderConnection } from '@/lib/ai-provider';
import { verifyOrigin } from '@/lib/csrf';
import type { SessionUser } from '@/types';

export async function POST(req: NextRequest) {
    if (!verifyOrigin(req)) {
        return NextResponse.json({ ok: false, message: 'Origine non autorisée' }, { status: 403 });
    }

    const session = await getSession();
    if (!session) {
        return NextResponse.json({ ok: false, message: 'Non authentifié' }, { status: 401 });
    }

    // Réservé aux ADMIN : ce endpoint fait émettre au serveur une requête vers
    // une URL fournie par le client (ollamaUrl) — ouvert à tous les rôles, ce
    // serait un vecteur SSRF vers le réseau interne Docker/VPC.
    if ((session.user as SessionUser).role !== 'ADMIN') {
        return NextResponse.json({ ok: false, message: 'Réservé aux administrateurs.' }, { status: 403 });
    }

    try {
        const body = await req.json().catch(() => ({}));
        const { mode, openaiApiKey, openaiModel, ollamaUrl, ollamaModel } = body;

        if (!mode || !['mock', 'openai', 'ollama'].includes(mode)) {
            return NextResponse.json({ ok: false, message: 'Mode IA non valide' }, { status: 400 });
        }

        const result = await testAIProviderConnection({
            mode,
            openaiApiKey,
            openaiModel,
            ollamaUrl,
            ollamaModel,
        });

        return NextResponse.json(result);
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Erreur inattendue';
        return NextResponse.json({ ok: false, message: `Erreur lors du test : ${msg}` }, { status: 500 });
    }
}
