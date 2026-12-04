/**
 * app/api/dashboard/stats/route.ts
 * Agrège les KPIs de sécurité depuis PostgreSQL.
 */
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

// Agrégats temps réel ($queryRaw) : jamais pré-rendus au build.
export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  }

  const now      = new Date();
  const last24h  = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const prev24h  = new Date(now.getTime() - 48 * 60 * 60 * 1000);

  const [
    // Période actuelle (24h)
    totalConnections,
    failedLogins,
    suspiciousApiCalls,
    serverErrors,
    activeAlerts,
    unusualActivities,
    // Période précédente (24h–48h) pour les tendances
    prevConnections,
    prevFailedLogins,
    prevApiCalls,
    prevServerErrors,
    prevAlerts,
    // Score de risque : logs critiques/high des 24h
    criticalCount,
    highCount,
    // Série temporelle : événements par heure sur 24h
    hourlyData,
    // Répartition par sévérité
    severityDist,
  ] = await Promise.all([
    // Actuels
    prisma.log.count({ where: { type: { in: ['login_attempt', 'login_failed'] }, timestamp: { gte: last24h } } }),
    prisma.log.count({ where: { type: 'login_failed', timestamp: { gte: last24h } } }),
    prisma.log.count({ where: { type: { in: ['api_unauthorized', 'api_call'] }, status: { in: ['unauthorized', 'blocked'] }, timestamp: { gte: last24h } } }),
    prisma.log.count({ where: { type: 'server_error', timestamp: { gte: last24h } } }),
    prisma.alert.count({ where: { status: { in: ['nouvelle', 'en_cours'] } } }),
    prisma.log.count({ where: { type: 'unusual_activity', timestamp: { gte: last24h } } }),
    // Précédents
    prisma.log.count({ where: { type: { in: ['login_attempt', 'login_failed'] }, timestamp: { gte: prev24h, lt: last24h } } }),
    prisma.log.count({ where: { type: 'login_failed', timestamp: { gte: prev24h, lt: last24h } } }),
    prisma.log.count({ where: { type: { in: ['api_unauthorized'] }, timestamp: { gte: prev24h, lt: last24h } } }),
    prisma.log.count({ where: { type: 'server_error', timestamp: { gte: prev24h, lt: last24h } } }),
    prisma.alert.count({ where: { status: { in: ['nouvelle', 'en_cours'] }, createdAt: { gte: prev24h, lt: last24h } } }),
    // Score
    prisma.log.count({ where: { severity: 'critical', timestamp: { gte: last24h } } }),
    prisma.log.count({ where: { severity: 'high',     timestamp: { gte: last24h } } }),
    // Série temporelle (raw query pour GROUP BY heure)
    prisma.$queryRaw<Array<{ hour: Date; connections: bigint; failures: bigint; api_errors: bigint; srv_errors: bigint }>>`
      SELECT
        date_trunc('hour', timestamp) AS hour,
        COUNT(*) FILTER (WHERE type IN ('login_attempt','login_failed'))         AS connections,
        COUNT(*) FILTER (WHERE type = 'login_failed')                            AS failures,
        COUNT(*) FILTER (WHERE type IN ('api_unauthorized') AND status = 'unauthorized') AS api_errors,
        COUNT(*) FILTER (WHERE type = 'server_error')                            AS srv_errors
      FROM "Log"
      WHERE timestamp >= ${last24h}
      GROUP BY hour
      ORDER BY hour ASC
    `,
    // Sévérité
    prisma.$queryRaw<Array<{ severity: string; count: bigint }>>`
      SELECT severity, COUNT(*) AS count
      FROM "Log"
      WHERE timestamp >= ${last24h}
      GROUP BY severity
    `,
  ]);

  // ── Calcul du score de risque global (0–100) ──
  const totalRecent = await prisma.log.count({ where: { timestamp: { gte: last24h } } });
  const rawScore    = criticalCount * 40 + highCount * 15 + failedLogins * 5 + serverErrors * 3;
  const riskScore   = Math.min(100, Math.round(rawScore / Math.max(totalRecent, 1) * 5));

  // ── Tendances ──────────────────────────────────
  function trend(curr: number, prev: number) {
    if (prev === 0) return curr > 0 ? 100 : 0;
    return Math.round(((curr - prev) / prev) * 100);
  }

  // ── Série temporelle ──────────────────────────
  const timeSeries = hourlyData.map((row) => ({
    hour:        `${new Date(row.hour).getHours()}h`,
    date:        new Date(row.hour).toISOString(),
    connections: Number(row.connections),
    failures:    Number(row.failures),
    apiErrors:   Number(row.api_errors),
    serverErrors: Number(row.srv_errors),
  }));

  // ── Sévérité ──────────────────────────────────
  const total   = severityDist.reduce((acc, r) => acc + Number(r.count), 0);
  const severity = severityDist.map((r) => ({
    severity:   r.severity,
    count:      Number(r.count),
    percentage: total > 0 ? Math.round((Number(r.count) / total) * 100) : 0,
  }));

  return NextResponse.json({
    stats: {
      totalConnections,
      failedLogins,
      suspiciousApiCalls,
      serverErrors,
      activeAlerts,
      unusualActivities,
      riskScore,
      trends: {
        totalConnections:   trend(totalConnections, prevConnections),
        failedLogins:       trend(failedLogins,     prevFailedLogins),
        suspiciousApiCalls: trend(suspiciousApiCalls, prevApiCalls),
        serverErrors:       trend(serverErrors,      prevServerErrors),
        activeAlerts:       trend(activeAlerts,      prevAlerts),
      },
    },
    timeSeries,
    severityDistribution: severity,
  });
}
