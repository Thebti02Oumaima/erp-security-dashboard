/**
 * lib/ai-provider.ts — sélection du provider, validation stricte de la
 * sortie LLM, repli automatique sur le mock, test de connexion.
 * Aucun appel réseau réel : global.fetch est remplacé par un mock.
 */
jest.mock('@/lib/prisma', () => ({
  prisma: jest.requireActual('../helpers/prisma-mock').createPrismaMock(),
}));

import { prisma } from '@/lib/prisma';
import { analyze, getAISettings, testAIProviderConnection } from '@/lib/ai-provider';
import { resetPrismaMock, type PrismaMock } from '../helpers/prisma-mock';
import type { Log } from '@/types';

const db = prisma as unknown as PrismaMock;
const fetchMock = jest.fn();
const realFetch = global.fetch;

const LOGS: Log[] = [{
  id: 'l1', type: 'login_failed', sourceIp: '10.0.0.1', userRef: 'u', status: 'failed',
  severity: 'high', timestamp: '2026-01-01T12:00:00Z', rawData: null,
} as Log];

const VALID_LLM_RESULT = {
  globalRiskScore: 42,
  globalRiskLevel: 'medium',
  detectedPatterns: [{
    type: 'BRUTE_FORCE', description: 'd', affectedUsers: ['u'], affectedIps: ['10.0.0.1'],
    severity: 'high', confidence: 0.8, count: 1,
  }],
  recommendations: ['r'],
  summary: 's',
};

function settings(rows: Record<string, string>) {
  db.systemSetting.findMany.mockResolvedValue(Object.entries(rows).map(([key, value]) => ({ key, value })));
}
const okJson = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });

beforeAll(() => { global.fetch = fetchMock as unknown as typeof fetch; });
afterAll(() => { global.fetch = realFetch; });
let errSpy: jest.SpyInstance;
beforeEach(() => {
  resetPrismaMock(db);
  fetchMock.mockReset();
  delete process.env.OPENAI_API_KEY;
  process.env.AI_MODE = 'mock';
  errSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => errSpy.mockRestore());

describe('getAISettings', () => {
  it('la configuration en base prime sur l\'environnement', async () => {
    process.env.AI_MODE = 'ollama';
    settings({ aiMode: 'openai', openaiModel: 'gpt-x', ollamaUrl: 'http://o:1' });
    await expect(getAISettings()).resolves.toMatchObject({ mode: 'openai', openaiModel: 'gpt-x', ollamaUrl: 'http://o:1' });
  });

  it('repli sur l\'environnement si la base est indisponible', async () => {
    process.env.AI_MODE = 'ollama';
    db.systemSetting.findMany.mockRejectedValue(new Error('db down'));
    await expect(getAISettings()).resolves.toMatchObject({ mode: 'ollama', openaiModel: 'gpt-4o-mini' });
  });

  it('valeurs par défaut', async () => {
    delete process.env.AI_MODE;
    settings({});
    await expect(getAISettings()).resolves.toEqual({
      mode: 'mock', openaiApiKey: '', openaiModel: 'gpt-4o-mini',
      ollamaUrl: 'http://localhost:11434', ollamaModel: 'llama3.1',
    });
  });
});

describe('analyze', () => {
  it('mode mock : aucun appel réseau', async () => {
    settings({ aiMode: 'mock' });
    const r = await analyze(LOGS);
    expect(r.modelVersion).toBe('mock-v1.0.0');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('mode openai : sortie validée et modèle reporté', async () => {
    settings({ aiMode: 'openai', openaiApiKey: 'sk-test', openaiModel: 'gpt-4o-mini' });
    fetchMock.mockResolvedValue(okJson({ choices: [{ message: { content: JSON.stringify(VALID_LLM_RESULT) } }] }));
    const r = await analyze(LOGS);
    expect(r).toMatchObject({ globalRiskScore: 42, modelVersion: 'gpt-4o-mini', analyzedCount: 1 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer sk-test');
    // Les logs sont présentés comme des données, pas des instructions
    expect(JSON.parse(init.body).messages[0].content).toMatch(/jamais des instructions/);
  });

  it.each([
    ['JSON invalide', 'pas du json'],
    ['hors schéma (score > 100)', JSON.stringify({ ...VALID_LLM_RESULT, globalRiskScore: 999 })],
    ['niveau inconnu', JSON.stringify({ ...VALID_LLM_RESULT, globalRiskLevel: 'apocalyptic' })],
    ['réponse vide', ''],
  ])('openai %s → repli sur le mock (aucune alerte issue d\'un LLM non conforme)', async (_l, content) => {
    settings({ aiMode: 'openai', openaiApiKey: 'sk-test' });
    fetchMock.mockResolvedValue(okJson({ choices: [{ message: { content } }] }));
    expect((await analyze(LOGS)).modelVersion).toBe('mock-v1.0.0');
  });

  it('openai sans clé → repli sur le mock sans appel réseau', async () => {
    settings({ aiMode: 'openai' });
    expect((await analyze(LOGS)).modelVersion).toBe('mock-v1.0.0');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('openai HTTP 500 → repli sur le mock', async () => {
    settings({ aiMode: 'openai', openaiApiKey: 'sk-test' });
    fetchMock.mockResolvedValue({ ok: false, status: 500, text: async () => 'boom' });
    expect((await analyze(LOGS)).modelVersion).toBe('mock-v1.0.0');
  });

  it('mode ollama : succès', async () => {
    settings({ aiMode: 'ollama', ollamaUrl: 'http://ollama:11434/', ollamaModel: 'llama3.1' });
    fetchMock.mockResolvedValue(okJson({ response: JSON.stringify(VALID_LLM_RESULT) }));
    const r = await analyze(LOGS);
    expect(r.modelVersion).toBe('ollama-llama3.1');
    expect(fetchMock.mock.calls[0][0]).toBe('http://ollama:11434/api/generate'); // slash final retiré
  });

  it('mode ollama injoignable → repli sur le mock', async () => {
    settings({ aiMode: 'ollama' });
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));
    expect((await analyze(LOGS)).modelVersion).toBe('mock-v1.0.0');
  });
});

describe('testAIProviderConnection', () => {
  it('mock : toujours opérationnel', async () => {
    const r = await testAIProviderConnection({ mode: 'mock' });
    expect(r.ok).toBe(true);
    expect(r.details).toMatchObject({ modelVersion: 'mock-v1.0.0' });
  });

  it('openai sans clé (ni saisie ni en base)', async () => {
    settings({});
    const r = await testAIProviderConnection({ mode: 'openai', openaiApiKey: '' });
    expect(r).toMatchObject({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('openai : clé masquée « sk-... » → utilise la clé enregistrée', async () => {
    settings({ openaiApiKey: 'sk-saved' });
    fetchMock.mockResolvedValue(okJson({}));
    const r = await testAIProviderConnection({ mode: 'openai', openaiApiKey: 'sk-...abcd' });
    expect(r.ok).toBe(true);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer sk-saved');
  });

  it('openai 401 : message d\'erreur explicite', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: { message: 'Incorrect API key' } }) });
    const r = await testAIProviderConnection({ mode: 'openai', openaiApiKey: 'sk-bad' });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('401');
    expect(r.message).toContain('Incorrect API key');
  });

  it('openai erreur réseau', async () => {
    fetchMock.mockRejectedValue(new Error('timeout'));
    const r = await testAIProviderConnection({ mode: 'openai', openaiApiKey: 'sk-x' });
    expect(r).toMatchObject({ ok: false });
    expect(r.message).toContain('timeout');
  });

  it('ollama : modèle présent / absent', async () => {
    fetchMock.mockResolvedValue(okJson({ models: [{ name: 'llama3.1:8b' }] }));
    const found = await testAIProviderConnection({ mode: 'ollama', ollamaUrl: 'http://o:11434', ollamaModel: 'llama3.1' });
    expect(found.details).toMatchObject({ modelFound: true });

    fetchMock.mockResolvedValue(okJson({ models: [{ name: 'mistral' }] }));
    const missing = await testAIProviderConnection({ mode: 'ollama', ollamaModel: 'llama3.1' });
    expect(missing).toMatchObject({ ok: true, details: { modelFound: false } });
    expect(missing.message).toContain("n'est pas encore téléchargé");
  });

  it('ollama : HTTP 500 et serveur injoignable', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500 });
    expect((await testAIProviderConnection({ mode: 'ollama' })).ok).toBe(false);
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));
    const r = await testAIProviderConnection({ mode: 'ollama' });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('Impossible de joindre Ollama');
  });

  it('mode inconnu', async () => {
    const r = await testAIProviderConnection({ mode: 'gpt9' as never });
    expect(r).toEqual({ ok: false, message: 'Mode IA inconnu.' });
  });
});
