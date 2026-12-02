/**
 * app/api/settings/route.ts
 * GET  → lit la configuration système (accessible à tout utilisateur connecté)
 * POST → met à jour la configuration (réservé aux ADMIN)
 */
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import type { SessionUser } from '@/types';
import { verifyOrigin } from '@/lib/csrf';
import { logger } from '@/lib/logger';

export async function GET() {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

    try {
        const rows = await prisma.systemSetting.findMany();
        const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));

        const rawApiKey = settings['openaiApiKey'] || process.env.OPENAI_API_KEY || '';
        const maskedApiKey = rawApiKey.length > 8
            ? `${rawApiKey.slice(0, 4)}...${rawApiKey.slice(-4)}`
            : rawApiKey ? '••••••••' : '';

        return NextResponse.json({
            aiMode: settings['aiMode'] ?? process.env.AI_MODE ?? 'mock',
            logInterval: Number(settings['logInterval'] ?? 3000),
            openaiApiKey: maskedApiKey,
            hasOpenAiKey: Boolean(rawApiKey),
            openaiModel: settings['openaiModel'] ?? process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
            ollamaUrl: settings['ollamaUrl'] ?? process.env.OLLAMA_URL ?? 'http://localhost:11434',
            ollamaModel: settings['ollamaModel'] ?? process.env.OLLAMA_MODEL ?? 'llama3.1',
        });
    } catch {
        return NextResponse.json({
            aiMode: 'mock',
            logInterval: 3000,
            openaiApiKey: '',
            hasOpenAiKey: Boolean(process.env.OPENAI_API_KEY),
            openaiModel: 'gpt-4o-mini',
            ollamaUrl: 'http://localhost:11434',
            ollamaModel: 'llama3.1',
        });
    }
}

export async function POST(req: NextRequest) {
    const correlationId = req.headers.get('x-correlation-id') ?? crypto.randomUUID();

    if (!verifyOrigin(req)) {
        logger.warn('csrf_rejected', { correlationId, path: '/api/settings' });
        return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
    }

    const session = await getSession();
    if (!session) {
        logger.warn('unauthenticated_access', { correlationId, path: '/api/settings' });
        return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    const adminId = (session.user as SessionUser).id;
    const role = (session.user as SessionUser).role;

    if (role !== 'ADMIN') {
        logger.warn('unauthorized_settings_change_attempt', { correlationId, userId: adminId, role });
        return NextResponse.json({ error: 'Réservé aux administrateurs.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const {
        aiMode,
        logInterval,
        openaiApiKey,
        openaiModel,
        ollamaUrl,
        ollamaModel,
    } = body as {
        aiMode?: string;
        logInterval?: number;
        openaiApiKey?: string;
        openaiModel?: string;
        ollamaUrl?: string;
        ollamaModel?: string;
    };

    logger.info('settings_change_attempt', { correlationId, adminId, requested: { aiMode, logInterval, openaiModel, ollamaUrl, ollamaModel } });

    const changements: Record<string, { avant: string | null; apres: string }> = {};

    // 1. aiMode
    if (aiMode && ['mock', 'openai', 'ollama'].includes(aiMode)) {
        const avant = await prisma.systemSetting.findUnique({ where: { key: 'aiMode' } });
        await prisma.systemSetting.upsert({
            where: { key: 'aiMode' },
            update: { value: aiMode },
            create: { key: 'aiMode', value: aiMode },
        });
        changements.aiMode = { avant: avant?.value ?? null, apres: aiMode };
        logger.info('setting_updated', { correlationId, adminId, key: 'aiMode', avant: avant?.value ?? null, apres: aiMode });
    }

    // 2. OpenAI API Key (sauvegardée seulement si nouvelle clé saisie et non masquée)
    if (openaiApiKey !== undefined) {
        const trimmed = openaiApiKey.trim();
        if (trimmed && !trimmed.includes('...') && !trimmed.includes('•••')) {
            const avant = await prisma.systemSetting.findUnique({ where: { key: 'openaiApiKey' } });
            await prisma.systemSetting.upsert({
                where: { key: 'openaiApiKey' },
                update: { value: trimmed },
                create: { key: 'openaiApiKey', value: trimmed },
            });
            changements.openaiApiKey = { avant: avant?.value ? '****' : null, apres: '****' };
            logger.info('setting_updated', { correlationId, adminId, key: 'openaiApiKey', avant: '****', apres: '****' });
        }
    }

    // 3. OpenAI Model
    if (openaiModel && typeof openaiModel === 'string') {
        const avant = await prisma.systemSetting.findUnique({ where: { key: 'openaiModel' } });
        await prisma.systemSetting.upsert({
            where: { key: 'openaiModel' },
            update: { value: openaiModel.trim() },
            create: { key: 'openaiModel', value: openaiModel.trim() },
        });
        changements.openaiModel = { avant: avant?.value ?? null, apres: openaiModel.trim() };
    }

    // 4. Ollama URL
    if (ollamaUrl && typeof ollamaUrl === 'string') {
        const avant = await prisma.systemSetting.findUnique({ where: { key: 'ollamaUrl' } });
        await prisma.systemSetting.upsert({
            where: { key: 'ollamaUrl' },
            update: { value: ollamaUrl.trim() },
            create: { key: 'ollamaUrl', value: ollamaUrl.trim() },
        });
        changements.ollamaUrl = { avant: avant?.value ?? null, apres: ollamaUrl.trim() };
    }

    // 5. Ollama Model
    if (ollamaModel && typeof ollamaModel === 'string') {
        const avant = await prisma.systemSetting.findUnique({ where: { key: 'ollamaModel' } });
        await prisma.systemSetting.upsert({
            where: { key: 'ollamaModel' },
            update: { value: ollamaModel.trim() },
            create: { key: 'ollamaModel', value: ollamaModel.trim() },
        });
        changements.ollamaModel = { avant: avant?.value ?? null, apres: ollamaModel.trim() };
    }

    // 6. logInterval
    if (logInterval && [1000, 3000, 5000].includes(Number(logInterval))) {
        const avant = await prisma.systemSetting.findUnique({ where: { key: 'logInterval' } });
        await prisma.systemSetting.upsert({
            where: { key: 'logInterval' },
            update: { value: String(logInterval) },
            create: { key: 'logInterval', value: String(logInterval) },
        });
        changements.logInterval = { avant: avant?.value ?? null, apres: String(logInterval) };
        logger.info('setting_updated', { correlationId, adminId, key: 'logInterval', avant: avant?.value ?? null, apres: String(logInterval) });
    }

    // Audit d'imputabilité
    if (Object.keys(changements).length > 0) {
        await prisma.auditTrail.create({
            data: {
                userId: adminId,
                action: 'SETTINGS_CHANGE',
                target: 'system_settings',
                metadata: { correlationId, changements },
            },
        });
    }

    logger.info('settings_change_success', { correlationId, adminId, changements });

    return NextResponse.json({ ok: true, changements });
}