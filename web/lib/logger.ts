/**
 * lib/logger.ts
 * Logger structuré JSON avec correlation_id, redaction automatique des
 * secrets, et scellement HMAC pour détecter toute falsification a posteriori.
 */
import crypto from 'crypto';

const CHAMPS_SENSIBLES = ['password', 'passwordHash', 'currentPassword', 'newPassword', 'token', 'secret', 'apiKey', 'x-webhook-secret', 'code', 'OTP'];

function redact(obj: Record<string, unknown>): Record<string, unknown>;
function redact(obj: unknown): unknown;
function redact(obj: unknown): unknown {
    if (obj === null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(redact);
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
        clean[k] = CHAMPS_SENSIBLES.some((s) => k.toLowerCase().includes(s.toLowerCase()))
            ? '[REDACTED]'
            : redact(v);
    }
    return clean;
}

function sign(entry: object): string {
    const secret = process.env.LOG_INTEGRITY_SECRET ?? '';
    return crypto.createHmac('sha256', secret).update(JSON.stringify(entry)).digest('hex');
}

function emit(level: 'info' | 'warn' | 'error', event: string, data: Record<string, unknown> = {}) {
    const redacted = redact(data) as Record<string, unknown> | null;
    const entry = Object.assign(
        { timestamp: new Date().toISOString(), level, event },
        redacted ?? {},
    );
    const signature = sign(entry);
    console.log(JSON.stringify({ ...entry, signature }));
}

export const logger = {
    info: (event: string, data?: Record<string, unknown>) => emit('info', event, data),
    warn: (event: string, data?: Record<string, unknown>) => emit('warn', event, data),
    error: (event: string, data?: Record<string, unknown>) => emit('error', event, data),
};

export function newCorrelationId(): string {
    return crypto.randomUUID();
}