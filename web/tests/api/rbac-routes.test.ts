/**
 * Routes protégées par session et rôle :
 * admin/users, settings (+ test-ai), profile, alerts, logs.
 * La session NextAuth est simulée (getSession mocké).
 */
jest.mock('@/lib/prisma', () => ({
  prisma: jest.requireActual('../helpers/prisma-mock').createPrismaMock(),
}));
jest.mock('@/lib/auth', () => ({ getSession: jest.fn() }));
jest.mock('@/lib/ai-provider', () => ({ testAIProviderConnection: jest.fn() }));

import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { testAIProviderConnection } from '@/lib/ai-provider';
import * as adminUsers from '@/app/api/admin/users/route';
import * as settings from '@/app/api/settings/route';
import * as testAi from '@/app/api/settings/test-ai/route';
import * as profile from '@/app/api/profile/route';
import * as alerts from '@/app/api/alerts/route';
import * as logs from '@/app/api/logs/route';
import { resetPrismaMock, type PrismaMock } from '../helpers/prisma-mock';
import { captureConsole, makeRequest, readJson, sessionFor } from '../helpers/http';

const db = prisma as unknown as PrismaMock;
const session = getSession as jest.Mock;
const asRole = (role: 'ADMIN' | 'ANALYSTE' | 'EMPLOYE' | null) =>
  session.mockResolvedValue(role ? sessionFor(role) : null);

let cap: ReturnType<typeof captureConsole>;
beforeEach(() => {
  resetPrismaMock(db);
  session.mockReset();
  (testAIProviderConnection as jest.Mock).mockReset();
  cap = captureConsole();
});
afterEach(() => cap.restore());

// ─────────────────────────────────────────────────────────────────────────────
describe('/api/admin/users', () => {
  const newUser = { name: 'Bob Martin', email: 'bob@test.local', password: 'Passw0rd!', role: 'ANALYSTE' };
  const create = (body: unknown, origin?: string | false) =>
    adminUsers.POST(makeRequest('/api/admin/users', { body, origin }));

  describe('GET', () => {
    it('401 sans session', async () => {
      asRole(null);
      expect((await adminUsers.GET()).status).toBe(401);
    });
    it.each(['ANALYSTE', 'EMPLOYE'] as const)('%s → 403', async (role) => {
      asRole(role);
      expect((await adminUsers.GET()).status).toBe(403);
      expect(db.user.findMany).not.toHaveBeenCalled();
    });
    it('ADMIN : liste sans aucun hash de mot de passe', async () => {
      asRole('ADMIN');
      db.user.findMany.mockResolvedValue([{ id: 'u', email: 'e' }]);
      const res = await adminUsers.GET();
      expect(res.status).toBe(200);
      const select = db.user.findMany.mock.calls[0][0].select;
      expect(select.passwordHash).toBeUndefined();
      expect(select.mfaSecret).toBeUndefined();
    });
  });

  describe('POST', () => {
    it('ADMIN crée un utilisateur : hash bcrypt 12, rôle upserté, audit écrit, mot de passe absent des logs', async () => {
      asRole('ADMIN');
      db.user.findUnique.mockResolvedValue(null);
      db.role.upsert.mockResolvedValue({ id: 'role-analyste' });
      db.user.create.mockResolvedValue({ id: 'new-1', name: 'Bob Martin', email: 'bob@test.local', role: { name: 'ANALYSTE' } });
      db.auditTrail.create.mockResolvedValue({});

      const res = await create(newUser);
      expect(res.status).toBe(201);
      const { data } = db.user.create.mock.calls[0][0];
      expect(bcrypt.getRounds(data.passwordHash)).toBe(12);
      expect(data.roleId).toBe('role-analyste');
      expect(db.role.upsert).toHaveBeenCalledWith(expect.objectContaining({
        where: { name: 'ANALYSTE' }, create: { name: 'ANALYSTE', permissions: ['read', 'view_ai'] },
      }));
      expect(db.auditTrail.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'USER_CREATE', userId: 'user-admin' }) });
      expect(JSON.stringify(await readJson(res))).not.toContain('passwordHash');
      expect(cap.output()).not.toContain('Passw0rd!');
    });

    it('ADMIN peut créer un EMPLOYE (permissions lecture seule)', async () => {
      asRole('ADMIN');
      db.user.findUnique.mockResolvedValue(null);
      db.role.upsert.mockResolvedValue({ id: 'r' });
      db.user.create.mockResolvedValue({ id: 'n' });
      db.auditTrail.create.mockResolvedValue({});
      expect((await create({ ...newUser, role: 'EMPLOYE' })).status).toBe(201);
      expect(db.role.upsert.mock.calls[0][0].create.permissions).toEqual(['read']);
    });

    it.each(['ANALYSTE', 'EMPLOYE'] as const)('%s → 403, rien n\'est créé', async (role) => {
      asRole(role);
      expect((await create(newUser)).status).toBe(403);
      expect(db.user.create).not.toHaveBeenCalled();
    });

    it('401 sans session', async () => {
      asRole(null);
      expect((await create(newUser)).status).toBe(401);
    });

    it.each([
      ['autre origine', 'https://evil.example'],
      ['sans en-tête Origin', false as const],
    ])('403 CSRF (%s), même pour un ADMIN', async (_l, origin) => {
      asRole('ADMIN');
      expect((await create(newUser, origin)).status).toBe(403);
      expect(session).not.toHaveBeenCalled(); // rejet avant même la session
    });

    it.each([
      ['nom trop court', { name: 'B' }],
      ['email invalide', { email: 'bob' }],
      ['mot de passe trop court', { password: '12345' }],
      ['rôle inconnu', { role: 'SUPERADMIN' }],
    ])('422 validation : %s', async (_l, patch) => {
      asRole('ADMIN');
      const res = await create({ ...newUser, ...patch });
      expect(res.status).toBe(422);
      expect((await readJson(res)).details).toBeDefined();
      expect(db.user.create).not.toHaveBeenCalled();
    });

    it('422 si corps vide / JSON invalide', async () => {
      asRole('ADMIN');
      expect((await adminUsers.POST(makeRequest('/api/admin/users', { rawBody: 'nope' }))).status).toBe(422);
    });

    it('409 si l\'email existe déjà', async () => {
      asRole('ADMIN');
      db.user.findUnique.mockResolvedValue({ id: 'exists' });
      expect((await create(newUser)).status).toBe(409);
      expect(db.user.create).not.toHaveBeenCalled();
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('/api/settings', () => {
  it('GET : 401 sans session', async () => {
    asRole(null);
    expect((await settings.GET()).status).toBe(401);
  });

  it('GET : la clé OpenAI n\'est jamais renvoyée en clair', async () => {
    asRole('ANALYSTE');
    db.systemSetting.findMany.mockResolvedValue([{ key: 'openaiApiKey', value: 'sk-abcdefghijklmnop' }, { key: 'aiMode', value: 'openai' }]);
    const body = await readJson(await settings.GET());
    expect(body).toMatchObject({ aiMode: 'openai', openaiApiKey: 'sk-a...mnop', hasOpenAiKey: true });
    expect(JSON.stringify(body)).not.toContain('sk-abcdefghijklmnop');
  });

  it('GET : valeurs par défaut si la base est indisponible', async () => {
    asRole('ADMIN');
    db.systemSetting.findMany.mockRejectedValue(new Error('down'));
    expect(await readJson(await settings.GET())).toMatchObject({ aiMode: 'mock', logInterval: 3000 });
  });

  const save = (body: unknown, origin?: string | false) => settings.POST(makeRequest('/api/settings', { body, origin }));

  it.each(['ANALYSTE', 'EMPLOYE'] as const)('POST : %s → 403', async (role) => {
    asRole(role);
    expect((await save({ aiMode: 'mock' })).status).toBe(403);
    expect(db.systemSetting.upsert).not.toHaveBeenCalled();
  });

  it('POST : 401 sans session, 403 CSRF', async () => {
    asRole(null);
    expect((await save({ aiMode: 'mock' })).status).toBe(401);
    asRole('ADMIN');
    expect((await save({ aiMode: 'mock' }, 'https://evil.example')).status).toBe(403);
  });

  it('POST ADMIN : enregistre les valeurs valides, ignore les invalides, audit sans la clé', async () => {
    asRole('ADMIN');
    db.systemSetting.findUnique.mockResolvedValue({ value: 'old' });
    db.systemSetting.upsert.mockResolvedValue({});
    db.auditTrail.create.mockResolvedValue({});
    const res = await save({
      aiMode: 'openai', openaiApiKey: 'sk-new-secret-key', openaiModel: ' gpt-4o ',
      ollamaUrl: 'http://ollama:11434', ollamaModel: 'llama3.1', logInterval: 5000,
    });
    expect(res.status).toBe(200);
    const keys = db.systemSetting.upsert.mock.calls.map((c) => c[0].where.key);
    expect(keys).toEqual(['aiMode', 'openaiApiKey', 'openaiModel', 'ollamaUrl', 'ollamaModel', 'logInterval']);
    const audit = JSON.stringify(db.auditTrail.create.mock.calls[0][0]);
    expect(audit).not.toContain('sk-new-secret-key');
    expect(cap.output()).not.toContain('sk-new-secret-key');
  });

  it('POST ADMIN : rejette aiMode / logInterval hors liste, ne réécrit pas une clé masquée', async () => {
    asRole('ADMIN');
    const res = await save({ aiMode: 'shell', logInterval: 7, openaiApiKey: 'sk-a...mnop' });
    expect(res.status).toBe(200);
    expect(await readJson(res)).toEqual({ ok: true, changements: {} });
    expect(db.systemSetting.upsert).not.toHaveBeenCalled();
    expect(db.auditTrail.create).not.toHaveBeenCalled();
  });
});

describe('/api/settings/test-ai', () => {
  const run = (body: unknown, origin?: string | false) => testAi.POST(makeRequest('/api/settings/test-ai', { body, origin }));

  it.each(['ANALYSTE', 'EMPLOYE'] as const)('%s → 403 (anti-SSRF : URL fournie par le client)', async (role) => {
    asRole(role);
    expect((await run({ mode: 'ollama', ollamaUrl: 'http://169.254.169.254' })).status).toBe(403);
    expect(testAIProviderConnection).not.toHaveBeenCalled();
  });

  it('401 sans session, 403 CSRF', async () => {
    asRole(null);
    expect((await run({ mode: 'mock' })).status).toBe(401);
    asRole('ADMIN');
    expect((await run({ mode: 'mock' }, false)).status).toBe(403);
  });

  it('ADMIN : 400 si mode invalide, 200 sinon, 500 si exception', async () => {
    asRole('ADMIN');
    expect((await run({ mode: 'rm -rf' })).status).toBe(400);
    (testAIProviderConnection as jest.Mock).mockResolvedValueOnce({ ok: true, message: 'ok' });
    expect((await run({ mode: 'mock' })).status).toBe(200);
    (testAIProviderConnection as jest.Mock).mockRejectedValueOnce(new Error('boom'));
    expect((await run({ mode: 'mock' })).status).toBe(500);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('/api/profile', () => {
  const OLD = 'Ancien-Pass1';
  const change = (body: unknown, origin?: string | false) => profile.POST(makeRequest('/api/profile', { body, origin }));
  const valid = { currentPassword: OLD, newPassword: 'Nouveau-Pass2', confirmPassword: 'Nouveau-Pass2' };

  it('GET : 401 sans session, 404 si supprimé, 200 sinon (sans hash)', async () => {
    asRole(null);
    expect((await profile.GET()).status).toBe(401);
    asRole('EMPLOYE');
    db.user.findUnique.mockResolvedValueOnce(null);
    expect((await profile.GET()).status).toBe(404);
    db.user.findUnique.mockResolvedValueOnce({ name: 'E', email: 'e@x', mfaEnabled: true, lastLoginAt: null, role: { name: 'EMPLOYE' } });
    const body = await readJson(await profile.GET());
    expect(body).toEqual({ name: 'E', email: 'e@x', role: 'EMPLOYE', mfaEnabled: true, lastLoginAt: null });
  });

  it('POST : change le mot de passe (tous rôles), audit, sans mot de passe dans les logs', async () => {
    asRole('EMPLOYE');
    db.user.findUnique.mockResolvedValue({ id: 'user-employe', passwordHash: bcrypt.hashSync(OLD, 4) });
    db.user.update.mockResolvedValue({});
    db.auditTrail.create.mockResolvedValue({});
    const res = await change(valid);
    expect(res.status).toBe(200);
    const { data } = db.user.update.mock.calls[0][0];
    expect(await bcrypt.compare('Nouveau-Pass2', data.passwordHash)).toBe(true);
    expect(db.auditTrail.create.mock.calls[0][0].data.action).toBe('PASSWORD_CHANGE');
    expect(cap.output()).not.toMatch(/Ancien-Pass1|Nouveau-Pass2/);
  });

  it('POST : 403 si mot de passe actuel incorrect', async () => {
    asRole('ANALYSTE');
    db.user.findUnique.mockResolvedValue({ id: 'u', passwordHash: bcrypt.hashSync(OLD, 4) });
    expect((await change({ ...valid, currentPassword: 'faux' })).status).toBe(403);
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it.each([
    ['trop court', { newPassword: 'court', confirmPassword: 'court' }],
    ['confirmation différente', { confirmPassword: 'Autre-Pass3' }],
    ['actuel manquant', { currentPassword: '' }],
  ])('POST : 400 %s', async (_l, patch) => {
    asRole('ANALYSTE');
    expect((await change({ ...valid, ...patch })).status).toBe(400);
  });

  it('POST : 400 si identique à l\'ancien', async () => {
    asRole('ANALYSTE');
    db.user.findUnique.mockResolvedValue({ id: 'u', passwordHash: bcrypt.hashSync('Meme-Pass123', 4) });
    expect((await change({ currentPassword: 'Meme-Pass123', newPassword: 'Meme-Pass123', confirmPassword: 'Meme-Pass123' })).status).toBe(400);
  });

  it('POST : 401 sans session, 403 CSRF, 404 utilisateur introuvable', async () => {
    asRole(null);
    expect((await change(valid)).status).toBe(401);
    asRole('ADMIN');
    expect((await change(valid, 'https://evil.example')).status).toBe(403);
    db.user.findUnique.mockResolvedValue(null);
    expect((await change(valid)).status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('/api/alerts', () => {
  const ID = '3f2c8a3e-6b1d-4f2a-9c3e-2b7d1e5f8a90';

  it('GET : 401 sans session ; filtres + pagination', async () => {
    asRole(null);
    expect((await alerts.GET(makeRequest('/api/alerts'))).status).toBe(401);
    asRole('ANALYSTE');
    db.alert.findMany.mockResolvedValue([{ id: ID }]);
    db.alert.count.mockResolvedValue(41);
    const res = await alerts.GET(makeRequest('/api/alerts?severity=critical&status=nouvelle&page=2&pageSize=20&startDate=2026-01-01T00:00:00Z'));
    expect(await readJson(res)).toMatchObject({ total: 41, page: 2, pageSize: 20, totalPages: 3 });
    const args = db.alert.findMany.mock.calls[0][0];
    expect(args).toMatchObject({ skip: 20, take: 20, where: { severity: 'critical', status: 'nouvelle' } });
    expect(args.where.createdAt.gte).toEqual(new Date('2026-01-01T00:00:00Z'));
  });

  it('GET : 400 si paramètres invalides', async () => {
    asRole('ADMIN');
    expect((await alerts.GET(makeRequest('/api/alerts?pageSize=1000'))).status).toBe(400);
  });

  const patch = (id: string | null, body: unknown, origin?: string | false) =>
    alerts.PATCH(makeRequest(`/api/alerts${id ? `?id=${id}` : ''}`, { method: 'PATCH', body, origin }));

  it('PATCH : ANALYSTE résout une alerte (resolvedAt renseigné)', async () => {
    asRole('ANALYSTE');
    db.alert.update.mockResolvedValue({ id: ID, status: 'resolue' });
    expect((await patch(ID, { status: 'resolue' })).status).toBe(200);
    expect(db.alert.update.mock.calls[0][0].data.resolvedAt).toBeInstanceOf(Date);
  });

  it('PATCH : EMPLOYE (lecture seule) → 403', async () => {
    asRole('EMPLOYE');
    expect((await patch(ID, { status: 'resolue' })).status).toBe(403);
    expect(db.alert.update).not.toHaveBeenCalled();
  });

  it('PATCH : 403 CSRF, 401 sans session, 400 id manquant / JSON invalide, 422 statut invalide', async () => {
    asRole('ADMIN');
    expect((await patch(ID, { status: 'resolue' }, 'https://evil.example')).status).toBe(403);
    expect((await patch(null, { status: 'resolue' })).status).toBe(400);
    expect((await alerts.PATCH(makeRequest(`/api/alerts?id=${ID}`, { method: 'PATCH', rawBody: '{' }))).status).toBe(400);
    expect((await patch(ID, { status: 'supprimee' })).status).toBe(422);
    asRole(null);
    expect((await patch(ID, { status: 'resolue' })).status).toBe(401);
  });

  it('PATCH : 404 si l\'alerte n\'existe pas (au lieu d\'une erreur 500)', async () => {
    asRole('ADMIN');
    db.alert.update.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: 'test' }));
    expect((await patch(ID, { status: 'en_cours' })).status).toBe(404);
  });

  it('PATCH : une autre erreur base n\'est pas masquée en 404', async () => {
    asRole('ADMIN');
    db.alert.update.mockRejectedValue(new Error('connexion perdue'));
    await expect(patch(ID, { status: 'en_cours' })).rejects.toThrow('connexion perdue');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('/api/logs', () => {
  it('GET : 401 sans session, 403 EMPLOYE', async () => {
    asRole(null);
    expect((await logs.GET(makeRequest('/api/logs'))).status).toBe(401);
    asRole('EMPLOYE');
    expect((await logs.GET(makeRequest('/api/logs'))).status).toBe(403);
  });

  it('GET ANALYSTE : filtres, recherche, tri, pagination', async () => {
    asRole('ANALYSTE');
    db.log.findMany.mockResolvedValue([]);
    db.log.count.mockResolvedValue(0);
    const res = await logs.GET(makeRequest('/api/logs?type=login_failed&severity=high&status=failed&sourceIp=10.0.0.1&userRef=bob&search=adm&sortBy=severity&sortOrder=asc&page=3&pageSize=10&startDate=2026-01-01T00:00:00Z&endDate=2026-01-02T00:00:00Z', {
      headers: { 'x-forwarded-for': '198.51.100.40' },
    }));
    expect(res.status).toBe(200);
    const args = db.log.findMany.mock.calls[0][0];
    expect(args).toMatchObject({ skip: 20, take: 10, orderBy: { severity: 'asc' } });
    expect(args.where).toMatchObject({ type: 'login_failed', severity: 'high', status: 'failed', sourceIp: '10.0.0.1' });
    expect(args.where.OR).toHaveLength(4);
  });

  it('GET : tri par type et par défaut (timestamp)', async () => {
    asRole('ADMIN');
    db.log.findMany.mockResolvedValue([]);
    db.log.count.mockResolvedValue(0);
    await logs.GET(makeRequest('/api/logs?sortBy=type', { headers: { 'x-forwarded-for': '198.51.100.41' } }));
    await logs.GET(makeRequest('/api/logs', { headers: { 'x-forwarded-for': '198.51.100.41' } }));
    expect(db.log.findMany.mock.calls[0][0].orderBy).toEqual({ type: 'desc' });
    expect(db.log.findMany.mock.calls[1][0].orderBy).toEqual({ timestamp: 'desc' });
  });

  it('GET : 400 paramètres invalides (pas d\'injection dans sortBy)', async () => {
    asRole('ADMIN');
    expect((await logs.GET(makeRequest('/api/logs?sortBy=passwordHash', { headers: { 'x-forwarded-for': '198.51.100.42' } }))).status).toBe(400);
  });

  it('GET : 429 au-delà de la limite par IP', async () => {
    asRole('ADMIN');
    db.log.findMany.mockResolvedValue([]);
    db.log.count.mockResolvedValue(0);
    const req = () => logs.GET(makeRequest('/api/logs', { headers: { 'x-forwarded-for': '198.51.100.99' } }));
    for (let i = 0; i < 60; i++) expect((await req()).status).toBe(200);
    expect((await req()).status).toBe(429);
  });

  const post = (body: unknown, origin?: string | false, ip = '198.51.100.50') =>
    logs.POST(makeRequest('/api/logs', { body, origin, headers: { 'x-forwarded-for': ip } }));
  const entry = { type: 'login_failed', sourceIp: '10.0.0.5', status: 'failed' };

  it('POST ADMIN : objet unique ou tableau', async () => {
    asRole('ADMIN');
    db.log.createMany.mockResolvedValue({ count: 1 });
    expect((await post(entry)).status).toBe(201);
    db.log.createMany.mockResolvedValue({ count: 2 });
    const res = await post([entry, { ...entry, rawData: { a: 1 } }]);
    expect(await readJson(res)).toEqual({ created: 2 });
  });

  it.each(['ANALYSTE', 'EMPLOYE'] as const)('POST : %s → 403', async (role) => {
    asRole(role);
    expect((await post(entry)).status).toBe(403);
    expect(db.log.createMany).not.toHaveBeenCalled();
  });

  it('POST : 403 CSRF, 401 sans session, 400 JSON invalide, 422 validation', async () => {
    asRole('ADMIN');
    expect((await post(entry, 'https://evil.example')).status).toBe(403);
    expect((await logs.POST(makeRequest('/api/logs', { rawBody: '[', headers: { 'x-forwarded-for': '198.51.100.51' } }))).status).toBe(400);
    expect((await post({ ...entry, sourceIp: 'not-an-ip' })).status).toBe(422);
    asRole(null);
    expect((await post(entry)).status).toBe(401);
  });
});
