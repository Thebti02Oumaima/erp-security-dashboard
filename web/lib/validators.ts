/**
 * lib/validators.ts
 * Schémas Zod de validation des entrées API.
 */
import { z } from 'zod';

// ── Enums partagés ────────────────────────────

export const LogTypeSchema = z.enum([
  'login_attempt', 'login_failed', 'api_call', 'api_unauthorized',
  'server_error', 'unusual_activity', 'data_export', 'permission_change',
]);

export const SeveritySchema = z.enum(['critical', 'high', 'medium', 'low', 'info']);
export const LogStatusSchema = z.enum(['success', 'failed', 'unauthorized', 'ok', 'error_500', 'blocked', 'warning']);
export const AlertStatusSchema = z.enum(['nouvelle', 'en_cours', 'resolue', 'ignoree']);

// ── Logs ──────────────────────────────────────

export const LogFiltersSchema = z.object({
  type:      LogTypeSchema.optional(),
  severity:  SeveritySchema.optional(),
  status:    LogStatusSchema.optional(),
  userRef:   z.string().min(1).max(100).optional(),
  // Zod v4 : z.string().ip() a été supprimé → z.ipv4() / z.ipv6()
  sourceIp:  z.union([z.ipv4(), z.ipv6()]).optional(),
  startDate: z.string().datetime().optional(),
  endDate:   z.string().datetime().optional(),
  search:    z.string().min(1).max(200).optional(),
  page:      z.coerce.number().int().positive().default(1),
  pageSize:  z.coerce.number().int().min(1).max(200).default(25),
  sortBy:    z.enum(['timestamp', 'severity', 'type']).default('timestamp'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const CreateLogSchema = z.object({
  type:     LogTypeSchema,
  sourceIp: z.union([z.ipv4(), z.ipv6()]),
  userRef:  z.string().max(100).optional(),
  status:   LogStatusSchema,
  severity: SeveritySchema.default('info'),
  // Zod v4 : z.record() exige une clé ET une valeur
  rawData:  z.record(z.string(), z.unknown()).optional(),
});

export const ImportLogsSchema = z.array(CreateLogSchema).min(1).max(5000);

// ── Alertes ───────────────────────────────────

export const AlertFiltersSchema = z.object({
  severity:  SeveritySchema.optional(),
  status:    AlertStatusSchema.optional(),
  startDate: z.string().datetime().optional(),
  endDate:   z.string().datetime().optional(),
  page:      z.coerce.number().int().positive().default(1),
  pageSize:  z.coerce.number().int().min(1).max(100).default(20),
});

export const UpdateAlertSchema = z.object({
  status: AlertStatusSchema,
});

// ── AI Analysis ───────────────────────────────

export const AIAnalysisRequestSchema = z.object({
  logIds: z.array(z.string().uuid()).max(500).optional(),
  limit:  z.coerce.number().int().min(1).max(500).default(100),
});

// ── Auth ──────────────────────────────────────

export const LoginSchema = z.object({
  email:    z.string().email('Email invalide'),
  password: z.string().min(6, 'Mot de passe trop court (min. 6 caractères)'),
});

export const OtpVerifySchema = z.object({
  code: z.string().length(6, 'Le code OTP doit contenir 6 chiffres').regex(/^\d+$/, 'Le code doit être numérique'),
});

// ── n8n Webhook ───────────────────────────────

export const N8nWebhookSchema = z.object({
  event:  z.enum(['alert', 'report']),
  secret: z.string().min(1),
  data: z.object({
    logId:       z.string().uuid().optional(),
    severity:    SeveritySchema.optional(),
    title:       z.string().max(200).optional(),
    description: z.string().max(1000).optional(),
    timestamp:   z.string().datetime().optional(),
  }),
});

// ── Helper ────────────────────────────────────

export type LogFiltersInput     = z.infer<typeof LogFiltersSchema>;
export type CreateLogInput      = z.infer<typeof CreateLogSchema>;
export type AlertFiltersInput   = z.infer<typeof AlertFiltersSchema>;
export type UpdateAlertInput    = z.infer<typeof UpdateAlertSchema>;
export type AIAnalysisInput     = z.infer<typeof AIAnalysisRequestSchema>;
export type LoginInput          = z.infer<typeof LoginSchema>;
export type N8nWebhookInput     = z.infer<typeof N8nWebhookSchema>;
