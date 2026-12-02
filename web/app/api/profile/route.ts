/**
 * app/api/profile/route.ts
 * GET  → retourne les infos du compte connecté (nom, email, rôle, statut MFA)
 * POST → change le mot de passe de l'utilisateur connecté, après vérification
 *        de l'ancien mot de passe (sécurité de base contre le vol de session).
 */
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import type { SessionUser } from '@/types';
import { verifyOrigin } from '@/lib/csrf';
import { logger } from '@/lib/logger';

const changePasswordSchema = z
    .object({
        currentPassword: z.string().min(1, 'Mot de passe actuel requis'),
        newPassword: z.string().min(8, 'Le nouveau mot de passe doit contenir au moins 8 caractères'),
        confirmPassword: z.string().min(1, 'Confirmation requise'),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
        message: 'La confirmation ne correspond pas au nouveau mot de passe',
        path: ['confirmPassword'],
    });

export async function GET() {
    const session = await getSession();
    if (!session) {
        return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    const userId = (session.user as SessionUser).id;

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            name: true,
            email: true,
            mfaEnabled: true,
            lastLoginAt: true,
            role: { select: { name: true } },
        },
    });

    if (!user) {
        return NextResponse.json({ error: 'Utilisateur introuvable' }, { status: 404 });
    }

    return NextResponse.json({
        name: user.name,
        email: user.email,
        role: user.role.name,
        mfaEnabled: user.mfaEnabled,
        lastLoginAt: user.lastLoginAt,
    });
}

export async function POST(req: NextRequest) {
    const correlationId = req.headers.get('x-correlation-id') ?? crypto.randomUUID();

    if (!verifyOrigin(req)) {
        logger.warn('csrf_rejected', { correlationId, path: '/api/profile' });
        return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
    }

    const session = await getSession();
    if (!session) {
        logger.warn('unauthenticated_access', { correlationId, path: '/api/profile' });
        return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    const userId = (session.user as SessionUser).id;
    logger.info('password_change_attempt', { correlationId, userId });

    const body = await req.json().catch(() => null);
    const parsed = changePasswordSchema.safeParse(body);

    if (!parsed.success) {
        logger.warn('password_change_validation_failed', {
            correlationId,
            userId,
            errors: parsed.error.flatten(),
        });
        return NextResponse.json(
            { error: parsed.error.issues[0]?.message ?? 'Requête invalide' },
            { status: 400 }
        );
    }

    const { currentPassword, newPassword } = parsed.data;

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, passwordHash: true },
    });

    if (!user) {
        logger.error('password_change_user_not_found', { correlationId, userId });
        return NextResponse.json({ error: 'Utilisateur introuvable' }, { status: 404 });
    }

    // Vérification de l'ancien mot de passe avant toute modification
    const motDePasseValide = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!motDePasseValide) {
        logger.warn('password_change_wrong_current_password', { correlationId, userId });
        return NextResponse.json({ error: 'Mot de passe actuel incorrect' }, { status: 403 });
    }

    // Empêche de "changer" le mot de passe pour le même mot de passe
    const memeMotDePasse = await bcrypt.compare(newPassword, user.passwordHash);
    if (memeMotDePasse) {
        logger.warn('password_change_same_password', { correlationId, userId });
        return NextResponse.json(
            { error: 'Le nouveau mot de passe doit être différent de l\'ancien' },
            { status: 400 }
        );
    }

    const nouveauHash = await bcrypt.hash(newPassword, 12);

    await prisma.user.update({
        where: { id: userId },
        data: { passwordHash: nouveauHash },
    });

    // Traçabilité — cohérent avec le modèle AuditTrail déjà présent dans ton schema
    await prisma.auditTrail.create({
        data: {
            userId,
            action: 'PASSWORD_CHANGE',
            target: `user:${userId}`,
            metadata: { correlationId },
        },
    });

    logger.info('password_change_success', { correlationId, userId });

    return NextResponse.json({ ok: true, message: 'Mot de passe mis à jour avec succès' });
}