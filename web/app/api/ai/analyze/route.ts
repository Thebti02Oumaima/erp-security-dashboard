/**
 * app/api/ai/analyze/route.ts
 * POST — Analyse un lot de logs avec le moteur IA (mock ou réel).
 */
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { analyze } from '@/lib/ai-provider';
import { AIAnalysisRequestSchema } from '@/lib/validators';
import type { Log } from '@/types';
import { Prisma } from "@prisma/client";
import { verifyOrigin } from '@/lib/csrf';
import { safeSecretEquals } from '@/lib/secret-compare';

/** En-tête utilisé par les appels machine-à-machine (n8n) */
const INTERNAL_KEY_HEADER = 'x-internal-api-key';

/**
 * Deux modes d'authentification :
 *  - navigateur : session NextAuth + contrôle d'origine (CSRF) ;
 *  - machine (n8n) : en-tête x-internal-api-key == AI_INTERNAL_API_KEY.
 * Une clé fournie mais invalide est refusée (pas de repli sur la session).
 * Si AI_INTERNAL_API_KEY n'est pas défini, seul le mode session est possible.
 */
async function authenticate(req: NextRequest): Promise<NextResponse | null> {
  const internalKey = req.headers.get(INTERNAL_KEY_HEADER);
  if (internalKey !== null) {
    return safeSecretEquals(internalKey, process.env.AI_INTERNAL_API_KEY)
      ? null
      : NextResponse.json({ error: 'Clé interne invalide' }, { status: 401 });
  }
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
  }
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  return null;
}

export async function POST(req: NextRequest) {
  const denied = await authenticate(req);
  if (denied) return denied;

  let body: unknown;
  try { body = await req.json(); }
  catch { body = {}; }

  const parsed = AIAnalysisRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Données invalides', details: parsed.error.flatten() }, { status: 422 });
  }

  const { logIds, limit } = parsed.data;

  // Récupérer les logs à analyser
  const rawLogs = await prisma.log.findMany({
    where: logIds && logIds.length > 0
      ? { id: { in: logIds } }
      : { timestamp: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
    orderBy: { timestamp: 'desc' },
    take: limit,
    include: { score: true },
  });

  if (rawLogs.length === 0) {
    return NextResponse.json({ error: 'Aucun log trouvé pour l\'analyse' }, { status: 404 });
  }

  // Convertir pour correspondre au type Log (dates → strings)
  const logs = rawLogs.map((l) => ({
    ...l,
    timestamp: l.timestamp.toISOString(),
    rawData: l.rawData as Record<string, unknown> | null,
  })) as Log[];

  // Analyse IA
  const result = await analyze(logs);

  // Persister l'analyse en base
  await prisma.aIAnalysis.create({
    data: {
      analyzedLogsIds: rawLogs.map((l) => l.id),
      globalRiskScore: result.globalRiskScore,
      globalRiskLevel: result.globalRiskLevel,
      summary: result.summary,
      detectedPatterns: result.detectedPatterns as unknown as Prisma.InputJsonValue,
      recommendations: result.recommendations,
      modelVersion: result.modelVersion,
    },
  });

  // Créer des alertes pour les patterns critiques
  for (const pattern of result.detectedPatterns) {
    if (pattern.severity === 'critical' || pattern.severity === 'high') {
      // Trouver un log représentatif pour lier l'alerte
      const refLog = rawLogs.find(
        (l) => pattern.affectedIps.includes(l.sourceIp) || pattern.affectedUsers.includes(l.userRef ?? ''),
      );
      if (refLog) {
        await prisma.alert.create({
          data: {
            logId: refLog.id,
            severity: pattern.severity,
            status: 'nouvelle',
            title: `[IA] ${pattern.type.replace(/_/g, ' ')}`,
            description: pattern.description,
          },
        }).catch(() => { }); // Ignore les doublons éventuels
      }
    }
  }

  return NextResponse.json(result);
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const analyses = await prisma.aIAnalysis.findMany({
    orderBy: { createdAt: 'desc' },
    take: 10,
  });

  return NextResponse.json({ data: analyses });
}
