/**
 * lib/validators.ts — schémas Zod des entrées API.
 */
import {
  AIAnalysisRequestSchema,
  AlertFiltersSchema,
  CreateLogSchema,
  ImportLogsSchema,
  LogFiltersSchema,
  LoginSchema,
  N8nWebhookSchema,
  UpdateAlertSchema,
} from '@/lib/validators';

const UUID = '3f2c8a3e-6b1d-4f2a-9c3e-2b7d1e5f8a90';
const validLog = { type: 'login_failed', sourceIp: '192.168.1.10', status: 'failed' };

describe('LogFiltersSchema', () => {
  it('applique les valeurs par défaut', () => {
    expect(LogFiltersSchema.parse({})).toEqual({ page: 1, pageSize: 25, sortBy: 'timestamp', sortOrder: 'desc' });
  });

  it('convertit les query params texte en nombres', () => {
    expect(LogFiltersSchema.parse({ page: '3', pageSize: '50' })).toMatchObject({ page: 3, pageSize: 50 });
  });

  it.each([
    [{ pageSize: '201' }],
    [{ pageSize: '0' }],
    [{ page: '-1' }],
    [{ page: '1.5' }],
    [{ type: 'drop_table' }],
    [{ severity: 'urgent' }],
    [{ sourceIp: '999.1.1.1' }],
    [{ sourceIp: 'localhost' }],
    [{ startDate: 'hier' }],
    [{ sortBy: 'passwordHash' }],
    [{ search: 'x'.repeat(201) }],
  ])('rejette %j', (input) => {
    expect(LogFiltersSchema.safeParse(input).success).toBe(false);
  });

  it('accepte IPv4 et IPv6', () => {
    expect(LogFiltersSchema.safeParse({ sourceIp: '10.0.0.1' }).success).toBe(true);
    expect(LogFiltersSchema.safeParse({ sourceIp: '2001:db8::1' }).success).toBe(true);
  });
});

describe('CreateLogSchema / ImportLogsSchema', () => {
  it('sévérité « info » par défaut', () => {
    expect(CreateLogSchema.parse(validLog).severity).toBe('info');
  });

  it('accepte un rawData objet, rejette un rawData non-objet', () => {
    expect(CreateLogSchema.safeParse({ ...validLog, rawData: { a: 1 } }).success).toBe(true);
    expect(CreateLogSchema.safeParse({ ...validLog, rawData: 'texte' }).success).toBe(false);
  });

  it('borne la taille du lot : 1 à 5000', () => {
    expect(ImportLogsSchema.safeParse([]).success).toBe(false);
    expect(ImportLogsSchema.safeParse([validLog]).success).toBe(true);
    expect(ImportLogsSchema.safeParse(Array(5001).fill(validLog)).success).toBe(false);
  });

  it('rejette un userRef trop long', () => {
    expect(CreateLogSchema.safeParse({ ...validLog, userRef: 'u'.repeat(101) }).success).toBe(false);
  });
});

describe('Alertes', () => {
  it('AlertFiltersSchema : défauts et borne pageSize ≤ 100', () => {
    expect(AlertFiltersSchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(AlertFiltersSchema.safeParse({ pageSize: '101' }).success).toBe(false);
    expect(AlertFiltersSchema.safeParse({ status: 'archivee' }).success).toBe(false);
  });

  it('UpdateAlertSchema : statuts autorisés uniquement', () => {
    for (const status of ['nouvelle', 'en_cours', 'resolue', 'ignoree']) {
      expect(UpdateAlertSchema.safeParse({ status }).success).toBe(true);
    }
    expect(UpdateAlertSchema.safeParse({ status: 'supprimee' }).success).toBe(false);
    expect(UpdateAlertSchema.safeParse({}).success).toBe(false);
  });
});

describe('AIAnalysisRequestSchema', () => {
  it('limit par défaut 100, bornée 1..500', () => {
    expect(AIAnalysisRequestSchema.parse({}).limit).toBe(100);
    expect(AIAnalysisRequestSchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(AIAnalysisRequestSchema.safeParse({ limit: 501 }).success).toBe(false);
  });

  it('logIds : UUID uniquement, 500 max', () => {
    expect(AIAnalysisRequestSchema.safeParse({ logIds: [UUID] }).success).toBe(true);
    expect(AIAnalysisRequestSchema.safeParse({ logIds: ["1' OR 1=1 --"] }).success).toBe(false);
    expect(AIAnalysisRequestSchema.safeParse({ logIds: Array(501).fill(UUID) }).success).toBe(false);
  });
});

describe('LoginSchema', () => {
  it('email valide et mot de passe ≥ 6', () => {
    expect(LoginSchema.safeParse({ email: 'a@b.tn', password: 'abcdef' }).success).toBe(true);
    expect(LoginSchema.safeParse({ email: 'pas-un-email', password: 'abcdef' }).success).toBe(false);
    expect(LoginSchema.safeParse({ email: 'a@b.tn', password: 'abc' }).success).toBe(false);
  });
});

describe('N8nWebhookSchema', () => {
  it('accepte un événement alert complet', () => {
    const r = N8nWebhookSchema.safeParse({
      event: 'alert',
      secret: 's',
      data: { logId: UUID, severity: 'high', title: 't', timestamp: '2026-01-01T00:00:00Z' },
    });
    expect(r.success).toBe(true);
  });

  it('rejette un type d\'événement inconnu ou un titre trop long', () => {
    expect(N8nWebhookSchema.safeParse({ event: 'exec', secret: 's', data: {} }).success).toBe(false);
    expect(N8nWebhookSchema.safeParse({ event: 'alert', secret: 's', data: { title: 't'.repeat(201) } }).success).toBe(false);
  });
});
