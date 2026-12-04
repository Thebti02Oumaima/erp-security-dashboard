/**
 * app/api/alerts/route.ts
 * GET   — Récupérer les alertes (filtrées, paginées)
 * PATCH — Mettre à jour le statut d'une alerte
 */
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { AlertFiltersSchema, UpdateAlertSchema } from '@/lib/validators';
import { Prisma } from '@prisma/client';
import { verifyOrigin } from '@/lib/csrf';
import type { SessionUser } from '@/types';

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const url    = new URL(req.url);
  const params = Object.fromEntries(url.searchParams.entries());
  const parsed = AlertFiltersSchema.safeParse(params);

  if (!parsed.success) {
    return NextResponse.json({ error: 'Paramètres invalides', details: parsed.error.flatten() }, { status: 400 });
  }

  const { severity, status, startDate, endDate, page, pageSize } = parsed.data;

  const where: Prisma.AlertWhereInput = {};
  if (severity) where.severity = severity;
  if (status)   where.status   = status;
  if (startDate || endDate) {
    where.createdAt = {};
    if (startDate) where.createdAt.gte = new Date(startDate);
    if (endDate)   where.createdAt.lte = new Date(endDate);
  }

  const skip = (page - 1) * pageSize;

  const [alerts, total] = await Promise.all([
    prisma.alert.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: pageSize,
      include: {
        log: {
          select: {
            id: true, type: true, sourceIp: true, userRef: true,
            status: true, severity: true, timestamp: true,
          },
        },
      },
    }),
    prisma.alert.count({ where }),
  ]);

  return NextResponse.json({
    data:       alerts,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  });
}

export async function PATCH(req: NextRequest) {
  // Mutation : contrôle d'origine (defense-in-depth CSRF), comme les autres routes
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
  }

  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  // Le traitement des alertes est réservé aux rôles SOC (ADMIN, ANALYSTE).
  const role = (session.user as SessionUser).role;
  if (role !== 'ADMIN' && role !== 'ANALYSTE') {
    return NextResponse.json({ error: 'Accès refusé' }, { status: 403 });
  }

  const url     = new URL(req.url);
  const alertId = url.searchParams.get('id');
  if (!alertId) return NextResponse.json({ error: 'ID d\'alerte requis' }, { status: 400 });

  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: 'Corps JSON invalide' }, { status: 400 }); }

  const parsed = UpdateAlertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Données invalides', details: parsed.error.flatten() }, { status: 422 });
  }

  try {
    const alert = await prisma.alert.update({
      where: { id: alertId },
      data: {
        status:     parsed.data.status,
        resolvedAt: parsed.data.status === 'resolue' ? new Date() : undefined,
      },
    });
    return NextResponse.json(alert);
  } catch (err) {
    // P2025 = enregistrement introuvable → 404 (au lieu d'une erreur 500)
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      return NextResponse.json({ error: 'Alerte introuvable' }, { status: 404 });
    }
    throw err;
  }
}
