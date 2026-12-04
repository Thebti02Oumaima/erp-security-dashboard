import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import type { SessionUser } from '@/types';
import { verifyOrigin } from '@/lib/csrf';
import { logger } from '@/lib/logger';

const ROLE_PERMISSIONS: Record<string, string[]> = {
    ADMIN: ['read', 'write', 'delete', 'manage_users', 'view_ai', 'manage_alerts'],
    ANALYSTE: ['read', 'view_ai'],
    EMPLOYE: ['read'],
};

const CreateUserSchema = z.object({
    name: z.string().min(2, 'Nom trop court.'),
    email: z.string().email('Email invalide.'),
    password: z.string().min(6, 'Le mot de passe doit contenir au moins 6 caractères.'),
    role: z.enum(['ADMIN', 'ANALYSTE', 'EMPLOYE']),
});

async function requireAdminOrError() {
    const session = await getSession();
    if (!session) {
        return { error: NextResponse.json({ error: 'Non authentifié' }, { status: 401 }) };
    }
    const role = (session.user as SessionUser).role;
    if (role !== 'ADMIN') {
        return { error: NextResponse.json({ error: 'Réservé aux administrateurs.' }, { status: 403 }) };
    }
    return { session };
}

export async function GET() {
    const check = await requireAdminOrError();
    if (check.error) return check.error;

    const users = await prisma.user.findMany({
        select: {
            id: true,
            name: true,
            email: true,
            mfaEnabled: true,
            createdAt: true,
            lastLoginAt: true,
            role: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ data: users });
}

export async function POST(req: NextRequest) {
    const correlationId = req.headers.get('x-correlation-id') ?? crypto.randomUUID();

    if (!verifyOrigin(req)) {
        logger.warn('csrf_rejected', { correlationId, path: '/api/admin/users' });
        return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
    }

    const check = await requireAdminOrError();
    if (check.error) {
        logger.warn('unauthorized_user_creation_attempt', { correlationId });
        return check.error;
    }

    const adminId = (check.session!.user as SessionUser).id;

    const body = await req.json().catch(() => ({}));
    const parsed = CreateUserSchema.safeParse(body);
    if (!parsed.success) {
        logger.warn('user_creation_validation_failed', {
            correlationId,
            adminId,
            errors: parsed.error.flatten(),
        });
        return NextResponse.json({ error: 'Données invalides', details: parsed.error.flatten() }, { status: 422 });
    }

    const { name, email, password, role } = parsed.data;

    logger.info('user_creation_attempt', { correlationId, adminId, targetEmail: email, targetRole: role });

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
        logger.warn('user_creation_duplicate_email', { correlationId, adminId, targetEmail: email });
        return NextResponse.json({ error: 'Cet email est déjà utilisé.' }, { status: 409 });
    }

    const roleRecord = await prisma.role.upsert({
        where: { name: role },
        update: {},
        create: { name: role, permissions: ROLE_PERMISSIONS[role] },
    });

    const passwordHash = await bcrypt.hash(password, 12);

    const newUser = await prisma.user.create({
        data: { name, email, passwordHash, roleId: roleRecord.id, mfaEnabled: false },
        select: { id: true, name: true, email: true, createdAt: true, role: { select: { name: true } } },
    });

    // Audit d'imputabilité — qui a créé quel compte, avec quel rôle
    await prisma.auditTrail.create({
        data: {
            userId: adminId,
            action: 'USER_CREATE',
            target: `user:${newUser.id}`,
            metadata: { correlationId, createdEmail: email, createdRole: role },
        },
    });

    logger.info('user_creation_success', {
        correlationId,
        adminId,
        newUserId: newUser.id,
        newUserEmail: newUser.email,
        newUserRole: role,
    });

    return NextResponse.json({ data: newUser }, { status: 201 });
}