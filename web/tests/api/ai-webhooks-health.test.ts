/**
 * /api/ai/analyze (session OU clé interne), /api/webhooks/* (secret partagé),
 * /api/health, /api/dashboard/stats.
 */
jest.mock('@/lib/prisma', () => ({
  prisma: jest.requireActual('../helpers/prisma-mock').createPrismaMock(),
}));
jest.mock('@/lib/auth', () => ({ getSession: jest.fn() }));

import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import * as analyze from '@/app/api/ai/analyze/route';
import * as webhookN8n from '@/app/api/webhooks/n8n/route';
import * as webhookAlerts from '@/app/api/webhooks/alerts/route';
import * as health from '@/app/api/health/route';
import * as stats from '@/app/api/dashboard/stats/route';
import { resetPrismaMock, type PrismaMock } from '../helpers/prisma-mock';
import { captureConsole, makeRequest, readJson, sessionFor } from '../helpers/http';

const db = prisma as unknown as PrismaMock;
const session = getSession as jest.Mock;
const UUID = '3f2c8a3e-6b1d-4f2a-9c3e-2b7d1e5f8a90';

function dbLog(o: Record<string, unknown> = {}) {
  return {
    id: `log-${Math.random().toString(36).slice(2)}`, type: 'login_failed', sourceIp: '203.0.113.7',
    userRef: 'bob', status: 'failed', severity: 'high', timestamp: new Date('2026-03-10T12:00:00Z'),
    rawData: null, score: null, ...o,
  };
}

let cap: ReturnType<typeof captureConsole>;
beforeEach(() => {
  resetPrismaMock(db);
  session.mockReset();
  db.systemSetting.findMany.mockResolvedValue([]); // AI_MODE=mock (setup-env)
  db.aIAnalysis.create.mockResolvedValue({});
  db.alert.create.mockResolvedValue({ id: 'alert-1' });
  cap = captureConsole();
});
afterEach(() => cap.restore());

// ─────────────────────────────────────────────────────────────────────────────
describe('POST /api/ai/analyze', () => {
  const run = (body: unknown, opts: { origin?: string | false; key?: string } = {}) =>
    analyze.POST(makeRequest('/api/ai/analyze', {
      body, origin: opts.origin, headers: opts.key !== undefined ? { 'x-internal-api-key': opts.key } : {},
    }));

  it('session : analyse des 24 h, rapport persisté, alertes créées pour high/critical', async () => {
    session.mockResolvedValue(sessionFor('ANALYSTE'));
    db.log.findMany.mockResolvedValue(Array.from({ length: 6 }, () => dbLog()));
    const res = await run({});
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.detectedPatterns).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'BRUTE_FORCE' })]));
    expect(db.log.findMany.mock.calls[0][0].where.timestamp.gte).toBeInstanceOf(Date);
    expect(db.aIAnalysis.create).toHaveBeenCalledTimes(1);
    expect(db.alert.create).toHaveBeenCalled();
    expect(db.alert.create.mock.calls[0][0].data.title).toMatch(/^\[IA\]/);
  });

  it('logIds explicites et limit', async () => {
    session.mockResolvedValue(sessionFor('ADMIN'));
    db.log.findMany.mockResolvedValue([dbLog({ severity: 'info', type: 'login_attempt', status: 'success' })]);
    await run({ logIds: [UUID], limit: 10 });
    expect(db.log.findMany.mock.calls[0][0]).toMatchObject({ where: { id: { in: [UUID] } }, take: 10 });
    expect(db.alert.create).not.toHaveBeenCalled();
  });

  it('401 sans session, 403 CSRF', async () => {
    session.mockResolvedValue(null);
    expect((await run({})).status).toBe(401);
    session.mockResolvedValue(sessionFor('ADMIN'));
    expect((await run({}, { origin: 'https://evil.example' })).status).toBe(403);
  });

  it('clé interne valide : accepté sans session ni Origin (appel n8n)', async () => {
    db.log.findMany.mockResolvedValue([dbLog()]);
    const res = await run({}, { origin: false, key: 'test-internal-key' });
    expect(res.status).toBe(200);
    expect(session).not.toHaveBeenCalled();
  });

  it('clé interne invalide : 401, pas de repli sur la session', async () => {
    session.mockResolvedValue(sessionFor('ADMIN'));
    expect((await run({}, { key: 'mauvaise' })).status).toBe(401);
    expect(session).not.toHaveBeenCalled();
    expect(db.log.findMany).not.toHaveBeenCalled();
  });

  it('clé interne refusée si AI_INTERNAL_API_KEY n\'est pas configurée', async () => {
    const saved = process.env.AI_INTERNAL_API_KEY;
    delete process.env.AI_INTERNAL_API_KEY;
    try {
      expect((await run({}, { origin: false, key: '' })).status).toBe(401);
      expect((await run({}, { origin: false, key: 'test-internal-key' })).status).toBe(401);
    } finally {
      process.env.AI_INTERNAL_API_KEY = saved;
    }
  });

  it('422 si logIds non UUID, 404 si aucun log', async () => {
    session.mockResolvedValue(sessionFor('ANALYSTE'));
    expect((await run({ logIds: ['1 OR 1=1'] })).status).toBe(422);
    db.log.findMany.mockResolvedValue([]);
    expect((await run({})).status).toBe(404);
  });

  it('GET : 401 sans session, 10 dernières analyses sinon', async () => {
    session.mockResolvedValue(null);
    expect((await analyze.GET()).status).toBe(401);
    session.mockResolvedValue(sessionFor('ANALYSTE'));
    db.aIAnalysis.findMany.mockResolvedValue([{ id: 'a' }]);
    expect(await readJson(await analyze.GET())).toEqual({ data: [{ id: 'a' }] });
    expect(db.aIAnalysis.findMany.mock.calls[0][0].take).toBe(10);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('POST /api/webhooks/n8n (secret dans le corps)', () => {
  const hook = (body: unknown) => webhookN8n.POST(makeRequest('/api/webhooks/n8n', { body, origin: false }));
  const SECRET = 'test-webhook-secret';

  it('403 sans secret ou secret faux — AVANT toute validation (pas de fuite du schéma)', async () => {
    for (const body of [{}, { secret: 'faux', event: 'alert', data: {} }, { event: 'nimporte' }]) {
      const res = await hook(body);
      expect(res.status).toBe(403);
      expect((await readJson(res)).details).toBeUndefined();
    }
    expect(db.alert.create).not.toHaveBeenCalled();
  });

  it('403 si N8N_WEBHOOK_SECRET n\'est pas configuré (fail-closed)', async () => {
    const saved = process.env.N8N_WEBHOOK_SECRET;
    delete process.env.N8N_WEBHOOK_SECRET;
    try {
      expect((await hook({ secret: '', event: 'alert', data: {} })).status).toBe(403);
    } finally { process.env.N8N_WEBHOOK_SECRET = saved; }
  });

  it('400 JSON invalide, 422 payload invalide avec bon secret', async () => {
    expect((await webhookN8n.POST(makeRequest('/api/webhooks/n8n', { rawBody: '{', origin: false }))).status).toBe(400);
    expect((await hook({ secret: SECRET, event: 'exec', data: {} })).status).toBe(422);
  });

  it('alert sans logId : log synthétique + alerte', async () => {
    db.log.create.mockResolvedValue({ id: 'synth-1' });
    const res = await hook({ secret: SECRET, event: 'alert', data: { title: 'Pic', severity: 'critical' } });
    expect(await readJson(res)).toEqual({ success: true, alertId: 'alert-1' });
    expect(db.alert.create.mock.calls[0][0].data).toMatchObject({ logId: 'synth-1', severity: 'critical', title: 'Pic' });
  });

  it('alert avec logId existant, et événement report', async () => {
    await hook({ secret: SECRET, event: 'alert', data: { logId: UUID } });
    expect(db.log.create).not.toHaveBeenCalled();
    expect(db.alert.create.mock.calls[0][0].data).toMatchObject({ logId: UUID, severity: 'high', title: 'Alerte n8n' });
    expect(await readJson(await hook({ secret: SECRET, event: 'report', data: {} }))).toEqual({ success: true, event: 'report' });
  });
});

describe('POST /api/webhooks/alerts (en-tête x-webhook-secret)', () => {
  const ev = { type: 'login_failed', sourceIp: '203.0.113.7', userRef: 'bob', status: 'failed', severity: 'high', timestamp: '2026-03-10T12:00:00Z' };
  const hook = (body: unknown, secret: string | null = 'test-webhook-secret') =>
    webhookAlerts.POST(new Request('https://localhost/api/webhooks/alerts', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(secret !== null ? { 'x-webhook-secret': secret } : {}) },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }));

  it.each([[null], ['faux'], ['']])('401 secret %j, rien n\'est écrit, secret absent des logs', async (secret) => {
    expect((await hook({ evenements: [ev] }, secret)).status).toBe(401);
    expect(db.log.create).not.toHaveBeenCalled();
    expect(cap.output()).not.toContain('test-webhook-secret');
  });

  it('400 JSON invalide ou payload hors schéma', async () => {
    expect((await hook('{oops')).status).toBe(400);
    expect((await hook({ evenements: [] })).status).toBe(400);
    expect((await hook({ evenements: [{ ...ev, severity: 'apocalypse' }] })).status).toBe(400);
    expect((await hook({ evenements: Array(501).fill(ev) })).status).toBe(400);
  });

  it('lot valide : logs persistés, analyse IA, alertes high/critical', async () => {
    let n = 0;
    db.log.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: `l${++n}`, ...data }));
    const res = await hook({ evenements: Array(6).fill(ev) });
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.nb_evenements_recus).toBe(6);
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.aIAnalysis.create.mock.calls[0][0].data.logs.connect).toHaveLength(6);
    expect((body.alertes as unknown[]).length).toBeGreaterThan(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('GET /api/health', () => {
  it('est dynamique (jamais pré-rendu au build sans base)', () => {
    expect(health.dynamic).toBe('force-dynamic');
    expect(stats.dynamic).toBe('force-dynamic');
  });

  it('200 si la base répond, 503 sinon (sans détail d\'erreur)', async () => {
    db.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);
    const ok = await health.GET();
    expect(ok.status).toBe(200);
    expect(await readJson(ok)).toMatchObject({ status: 'ok', database: 'connected' });

    db.$queryRaw.mockRejectedValue(new Error("Can't reach database server at postgres:5432"));
    const ko = await health.GET();
    expect(ko.status).toBe(503);
    expect(JSON.stringify(await readJson(ko))).not.toContain('postgres:5432');
  });
});

describe('GET /api/dashboard/stats', () => {
  it('401 sans session', async () => {
    session.mockResolvedValue(null);
    expect((await stats.GET()).status).toBe(401);
  });

  it('agrège KPI, tendances, série horaire et répartition (BigInt → number)', async () => {
    session.mockResolvedValue(sessionFor('EMPLOYE'));
    // log.count dans l'ordre d'appel : 11 dans le Promise.all + le total des 24 h
    // (connexions, échecs, API suspectes, erreurs srv, inhabituels, 4 « précédents »,
    //  critiques, high, total) ; alert.count : actives, actives précédentes
    [100, 20, 5, 2, 3, 50, 10, 0, 4, 1, 4, 40].forEach((c) => db.log.count.mockResolvedValueOnce(c));
    [7, 7].forEach((c) => db.alert.count.mockResolvedValueOnce(c));
    db.$queryRaw
      .mockResolvedValueOnce([{ hour: new Date('2026-03-10T09:00:00Z'), connections: BigInt(4), failures: BigInt(1), api_errors: BigInt(0), srv_errors: BigInt(2) }])
      .mockResolvedValueOnce([{ severity: 'high', count: BigInt(3) }, { severity: 'info', count: BigInt(1) }]);

    const res = await stats.GET();
    expect(res.status).toBe(200);
    const body = await readJson(res) as { stats: Record<string, unknown>; timeSeries: unknown[]; severityDistribution: unknown[] };
    expect(body.stats).toMatchObject({ totalConnections: 100, failedLogins: 20, activeAlerts: 7 });
    expect((body.stats.trends as Record<string, number>).totalConnections).toBe(100); // 100 vs 50
    expect((body.stats.trends as Record<string, number>).serverErrors).toBe(-50);    // 2 vs 4
    expect(body.stats.riskScore).toEqual(expect.any(Number));
    expect(body.stats.riskScore as number).toBeLessThanOrEqual(100);
    expect(body.timeSeries).toEqual([expect.objectContaining({ hour: '9h', connections: 4, serverErrors: 2 })]);
    expect(body.severityDistribution).toEqual([
      { severity: 'high', count: 3, percentage: 75 },
      { severity: 'info', count: 1, percentage: 25 },
    ]);
  });
});
