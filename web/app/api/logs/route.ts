/**
 * app/api/logs/route.ts
 * GET  — Récupérer les logs (filtrés, paginés, triés) — ADMIN et ANALYSTE
 * POST — Créer un log ou importer un batch JSON — réservé à ADMIN
 */
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { rateLimit, getClientIp } from '@/lib/rate-limit';
import { LogFiltersSchema, ImportLogsSchema } from '@/lib/validators';
import { Prisma } from '@prisma/client';
import { verifyOrigin } from '@/lib/csrf';
import type { SessionUser } from '@/types';

export async function GET(req: NextRequest) {
  // Pas de vérification CSRF ici : une requête GET en lecture seule ne
  // modifie rien côté serveur, donc pas de risque CSRF à protéger.
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const role = (session.user as SessionUser).role;
  if (role !== 'ADMIN' && role !== 'ANALYSTE') {
    return NextResponse.json({ error: 'Accès refusé' }, { status: 403 });
  }

  // Rate limiting
  const ip = getClientIp(req);
  const limit = rateLimit(ip);
  if (!limit.success) {
    return NextResponse.json({ error: 'Trop de requêtes' }, { status: 429 });
  }

  // Parse & validate query params
  const url = new URL(req.url);
  const params = Object.fromEntries(url.searchParams.entries());
  const parsed = LogFiltersSchema.safeParse(params);

  if (!parsed.success) {
    return NextResponse.json({ error: 'Paramètres invalides', details: parsed.error.flatten() }, { status: 400 });
  }

  const {
    type, severity, status, userRef, sourceIp,
    startDate, endDate, search,
    page, pageSize, sortBy, sortOrder,
  } = parsed.data;

  const where: Prisma.LogWhereInput = {};
  if (type) where.type = type;
  if (severity) where.severity = severity;
  if (status) where.status = status;
  if (userRef) where.userRef = { contains: userRef, mode: 'insensitive' };
  if (sourceIp) where.sourceIp = sourceIp;
  if (startDate || endDate) {
    where.timestamp = {};
    if (startDate) where.timestamp.gte = new Date(startDate);
    if (endDate) where.timestamp.lte = new Date(endDate);
  }
  if (search) {
    where.OR = [
      { userRef: { contains: search, mode: 'insensitive' } },
      { sourceIp: { contains: search } },
      { type: { contains: search, mode: 'insensitive' } },
      { status: { contains: search, mode: 'insensitive' } },
    ];
  }

  const orderBy: Prisma.LogOrderByWithRelationInput =
    sortBy === 'severity'
      ? { severity: sortOrder }
      : sortBy === 'type'
        ? { type: sortOrder }
        : { timestamp: sortOrder };

  const skip = (page - 1) * pageSize;

  const [logs, total] = await Promise.all([
    prisma.log.findMany({
      where,
      orderBy,
      skip,
      take: pageSize,
      include: {
        score: true,
        alerts: { select: { id: true, severity: true, status: true } },
      },
    }),
    prisma.log.count({ where }),
  ]);

  return NextResponse.json({
    data: logs,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  });
}

export async function POST(req: NextRequest) {
  // POST modifie des données : la vérification CSRF est légitime ici.
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
  }

  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  // Import/création de logs : réservé aux administrateurs.
  const role = (session.user as SessionUser).role;
  if (role !== 'ADMIN') {
    return NextResponse.json({ error: 'Réservé aux administrateurs.' }, { status: 403 });
  }

  const ip = getClientIp(req);
  const limit = rateLimit(ip);
  if (!limit.success) return NextResponse.json({ error: 'Trop de requêtes' }, { status: 429 });

  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: 'Corps JSON invalide' }, { status: 400 }); }

  const isArray = Array.isArray(body);
  const dataArray = isArray ? body : [body];

  const parsed = ImportLogsSchema.safeParse(dataArray);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Données invalides', details: parsed.error.flatten() }, { status: 422 });
  }

  const result = await prisma.log.createMany({
    data: parsed.data.map((item) => ({
      ...item,
      rawData: item.rawData !== undefined
        ? (item.rawData as Prisma.InputJsonValue)
        : undefined,
    })),
    skipDuplicates: true,
  });

  return NextResponse.json({ created: result.count }, { status: 201 });
}