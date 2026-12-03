/**
 * lib/utils.ts, lib/logger.ts, lib/errors.ts, lib/secret-compare.ts
 */
import crypto from 'crypto';
import {
  ALERT_STATUS_CONFIG, LOG_TYPE_LABELS, SEVERITY_CONFIG,
  cn, computeTrend, formatDate, formatNumber, formatRelative, maskIp, truncate,
} from '@/lib/utils';
import { logger, newCorrelationId } from '@/lib/logger';
import { handleApiError } from '@/lib/errors';
import { safeSecretEquals } from '@/lib/secret-compare';
import { LogTypeSchema, AlertStatusSchema, SeveritySchema } from '@/lib/validators';
import { captureConsole } from '../helpers/http';

describe('utils', () => {
  it('cn fusionne les classes Tailwind sans conflit', () => {
    expect(cn('p-2', 'p-4')).toBe('p-4');
    expect(cn('text-sm', false && 'hidden', 'font-bold')).toBe('text-sm font-bold');
  });

  it('formatDate (fr, UTC en test)', () => {
    expect(formatDate('2026-03-05T14:07:00Z')).toBe('05/03/2026 14:07');
    expect(formatDate(new Date('2026-03-05T14:07:00Z'), 'dd MMMM yyyy')).toBe('05 mars 2026');
  });

  it('formatRelative', () => {
    expect(formatRelative(new Date(Date.now() - 2 * 24 * 3600 * 1000))).toMatch(/il y a 2 jours/);
  });

  it.each([[999, '999'], [1000, '1.0k'], [15_300, '15.3k'], [2_500_000, '2.5M']])('formatNumber(%d) = %s', (n, s) => {
    expect(formatNumber(n)).toBe(s);
  });

  it('computeTrend', () => {
    expect(computeTrend(0, 0)).toBe(0);
    expect(computeTrend(5, 0)).toBe(100);
    expect(computeTrend(150, 100)).toBe(50);
    expect(computeTrend(50, 100)).toBe(-50);
  });

  it('truncate', () => {
    expect(truncate('court')).toBe('court');
    expect(truncate('abcdef', 3)).toBe('abc…');
  });

  it('maskIp masque les deux derniers octets IPv4, laisse le reste intact', () => {
    expect(maskIp('192.168.1.45')).toBe('192.168.***.***');
    expect(maskIp('2001:db8::1')).toBe('2001:db8::1');
  });

  it('chaque valeur d\'enum a un libellé (pas de « undefined » dans l\'UI)', () => {
    for (const t of LogTypeSchema.options) expect(LOG_TYPE_LABELS[t]).toBeTruthy();
    for (const s of SeveritySchema.options) expect(SEVERITY_CONFIG[s].label).toBeTruthy();
    for (const s of AlertStatusSchema.options) expect(ALERT_STATUS_CONFIG[s].label).toBeTruthy();
  });
});

describe('logger', () => {
  it('JSON structuré, secrets masqués, scellement HMAC vérifiable', () => {
    const cap = captureConsole();
    try {
      logger.info('evt', { userId: 'u1', password: 'p@ss', nested: { apiKey: 'k', ok: 1 }, list: [{ token: 't' }], code: '123456' });
    } finally { cap.restore(); }
    const line = JSON.parse(cap.output());
    expect(line).toMatchObject({ level: 'info', event: 'evt', userId: 'u1', password: '[REDACTED]', code: '[REDACTED]' });
    expect(line.nested).toEqual({ apiKey: '[REDACTED]', ok: 1 });
    expect(line.list).toEqual([{ token: '[REDACTED]' }]);
    expect(cap.output()).not.toContain('p@ss');
    expect(cap.output()).not.toContain('123456');

    const { signature, ...entry } = line;
    const expected = crypto.createHmac('sha256', 'test-hmac-secret').update(JSON.stringify(entry)).digest('hex');
    expect(signature).toBe(expected);
  });

  it('warn / error et correlation id UUID', () => {
    const cap = captureConsole();
    try {
      logger.warn('w');
      logger.error('e', { x: null });
    } finally { cap.restore(); }
    expect(cap.output()).toContain('"level":"warn"');
    expect(cap.output()).toContain('"level":"error"');
    expect(newCorrelationId()).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('handleApiError', () => {
  it('500 générique : ni message Prisma, ni stack côté client', async () => {
    const cap = captureConsole();
    let res: Response;
    try {
      res = handleApiError(new Error('Invalid `prisma.user.findMany()` at /app/lib/x.ts'), 'corr-1');
    } finally { cap.restore(); }
    expect(res!.status).toBe(500);
    const body = await res!.json();
    expect(body.correlationId).toBe('corr-1');
    expect(JSON.stringify(body)).not.toMatch(/prisma|\/app\//);
    expect(cap.output()).toContain('corr-1'); // le détail reste dans les logs serveur
  });
});

describe('safeSecretEquals', () => {
  // Secret machine à haute entropie, comme AI_INTERNAL_API_KEY / N8N_WEBHOOK_SECRET
  const randomSecret = crypto.randomBytes(32).toString('hex');

  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['s3cret', 's3cret', true],
    ['s3cret', 's3creT', false],
    ['s3cre', 's3cret', false],       // plus court
    ['s3cret-extra', 's3cret', false], // plus long (préfixe identique)
    [' s3cret', 's3cret', false],     // espace parasite
    ['é', 'é', true],                  // UTF-8 multi-octets identiques
    ['é', 'e', false],                 // même nombre de caractères, octets différents
    ['', 's3cret', false],
    [null, 's3cret', false],
    [undefined, 's3cret', false],
    ['x', '', false],       // secret attendu vide : toujours refusé (fail-closed)
    ['x', undefined, false],
    ['x', null, false],
    ['', '', false],        // vide des deux côtés : jamais accepté
  ])('%j vs %j → %s', (received, expected, result) => {
    expect(safeSecretEquals(received as string | null | undefined, expected as string | null | undefined)).toBe(result);
  });

  it('accepte un secret aléatoire valide et refuse une variante de même longueur', () => {
    const lastChar = randomSecret.at(-1) === '0' ? '1' : '0';
    expect(safeSecretEquals(randomSecret, randomSecret)).toBe(true);
    expect(safeSecretEquals(randomSecret.slice(0, -1) + lastChar, randomSecret)).toBe(false);
  });

  it('refuse une valeur non textuelle sans lever d\'exception', () => {
    expect(safeSecretEquals(12345 as unknown as string, '12345')).toBe(false);
    expect(safeSecretEquals({} as unknown as string, randomSecret)).toBe(false);
  });

  it('longueurs différentes : refus sans exception, avec une comparaison en temps constant', () => {
    const spy = jest.spyOn(crypto, 'timingSafeEqual');
    expect(() => safeSecretEquals('a', randomSecret)).not.toThrow();
    expect(safeSecretEquals(randomSecret + 'x', randomSecret)).toBe(false);
    expect(spy).toHaveBeenCalled();
  });

  it('compare en temps constant sans calculer d\'empreinte (aucun hachage rapide)', () => {
    const compare = jest.spyOn(crypto, 'timingSafeEqual');
    const hash = jest.spyOn(crypto, 'createHash');
    expect(safeSecretEquals(randomSecret, randomSecret)).toBe(true);
    expect(compare).toHaveBeenCalledTimes(1);
    expect(hash).not.toHaveBeenCalled();
  });
});
