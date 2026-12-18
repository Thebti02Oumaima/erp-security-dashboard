/**
 * lib/mailer.ts — transport SMTP (vrai fournisseur ou Mailpit) et absence
 * de tout code OTP dans les logs, y compris quand SMTP n'est pas configuré.
 */
const sendMail = jest.fn();
const createTransport = jest.fn((_opts: Record<string, unknown>) => ({ sendMail }));
jest.mock('nodemailer', () => ({ __esModule: true, default: { createTransport: (o: Record<string, unknown>) => createTransport(o) } }));

import { sendOtpEmail, sendPasswordResetEmail } from '@/lib/mailer';
import { maskEmail, resolveOtpRecipient } from '@/lib/otp-recipient';
import { captureConsole } from '../helpers/http';

const SMTP_KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'OTP_REDIRECT_EMAIL',
  'OTP_RECIPIENT_MAP', 'SMTP_RELAY_HOST', 'SMTP_RELAY_PORT', 'SMTP_RELAY_USER', 'SMTP_RELAY_PASS'];
let cap: ReturnType<typeof captureConsole>;

beforeEach(() => {
  for (const k of SMTP_KEYS) delete process.env[k];
  sendMail.mockReset().mockResolvedValue({ messageId: 'm1' });
  createTransport.mockClear();
  cap = captureConsole();
});
afterEach(() => cap.restore());

describe.each([
  ['sendOtpEmail', sendOtpEmail],
  ['sendPasswordResetEmail', sendPasswordResetEmail],
] as const)('%s', (_name, send) => {
  it('sans SMTP_HOST : échec explicite, code jamais journalisé, aucun envoi', async () => {
    await expect(send('alice@test.local', '271828')).rejects.toThrow(/SMTP_HOST non configuré/);
    expect(sendMail).not.toHaveBeenCalled();
    expect(cap.output()).not.toContain('271828');
  });

  it('Mailpit : pas d\'authentification si SMTP_USER/SMTP_PASS sont vides', async () => {
    process.env.SMTP_HOST = 'mailpit';
    process.env.SMTP_PORT = '1025';
    await send('alice@test.local', '314159');
    const opts = createTransport.mock.calls[0][0];
    expect(opts).toEqual({ host: 'mailpit', port: 1025, secure: false });
    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe('alice@test.local');
    expect(mail.text).toContain('314159');
    expect(mail.html).toContain('314159');
    expect(mail.from).toContain('no-reply@secu-erp.local');
    expect(cap.output()).not.toContain('314159');
  });

  it('vrai SMTP : authentification, TLS direct sur 465, expéditeur et redirection', async () => {
    Object.assign(process.env, {
      SMTP_HOST: 'smtp.example.com', SMTP_PORT: '465', SMTP_USER: 'u', SMTP_PASS: 'p',
      SMTP_FROM: 'Sécu <s@example.com>', OTP_REDIRECT_EMAIL: 'inbox@example.com',
    });
    await send('alice@test.local', '161803');
    expect(createTransport.mock.calls[0][0]).toEqual({ host: 'smtp.example.com', port: 465, secure: true, auth: { user: 'u', pass: 'p' } });
    expect(sendMail.mock.calls[0][0]).toMatchObject({ from: 'Sécu <s@example.com>', to: 'inbox@example.com' });
    expect(cap.output()).not.toContain('161803');
  });

  it('port par défaut 587 (STARTTLS)', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    await send('a@b.c', '000111');
    expect(createTransport.mock.calls[0][0]).toMatchObject({ port: 587, secure: false });
  });

  it('propage l\'erreur SMTP à l\'appelant (qui répond 503)', async () => {
    process.env.SMTP_HOST = 'mailpit';
    sendMail.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(send('a@b.c', '999000')).rejects.toThrow('ECONNREFUSED');
    expect(cap.output()).not.toContain('999000');
  });
});

// ─── Redirection par compte vers un relais réel (OTP_RECIPIENT_MAP) ──────────
const RELAY_PASS = 'relay-app-password-xyz';
function relayEnv(extra: Record<string, string> = {}) {
  Object.assign(process.env, {
    SMTP_HOST: 'mailpit', SMTP_PORT: '1025',
    OTP_RECIPIENT_MAP: 'Admin@Gmail.com=perso.dest@gmail.com',
    SMTP_RELAY_HOST: 'smtp.gmail.com', SMTP_RELAY_PORT: '587',
    SMTP_RELAY_USER: 'erp.sender@gmail.com', SMTP_RELAY_PASS: RELAY_PASS, ...extra,
  });
}

describe.each([
  ['sendOtpEmail', sendOtpEmail],
  ['sendPasswordResetEmail', sendPasswordResetEmail],
] as const)('%s — redirection par compte', (_name, send) => {
  it('le code n\'apparaît jamais dans l\'objet du message', async () => {
    process.env.SMTP_HOST = 'mailpit';
    await send('alice@test.local', '424242');
    const mail = sendMail.mock.calls[0][0];
    expect(mail.subject).not.toMatch(/\d{6}/);
    expect(mail.text).toContain('424242');
  });

  it('compte listé : relais authentifié, STARTTLS exigé, vraie boîte destinataire', async () => {
    relayEnv();
    await send('admin@gmail.com', '135791');
    expect(createTransport.mock.calls[0][0]).toEqual({
      host: 'smtp.gmail.com', port: 587, secure: false, requireTLS: true,
      tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
      auth: { user: 'erp.sender@gmail.com', pass: RELAY_PASS },
    });
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: 'perso.dest@gmail.com', from: 'Sécu-ERP <erp.sender@gmail.com>' });
    const out = cap.output();
    expect(out).not.toContain('135791');
    expect(out).not.toContain(RELAY_PASS);
    expect(out).not.toContain('perso.dest@gmail.com');
    expect(out).toContain('p***t@gmail.com');
  });

  it('compte NON listé (analyste) : reste sur Mailpit, jamais redirigé ni relayé', async () => {
    relayEnv();
    await send('analyste@gmail.com', '246802');
    expect(createTransport.mock.calls[0][0]).toEqual({ host: 'mailpit', port: 1025, secure: false });
    expect(sendMail.mock.calls[0][0].to).toBe('analyste@gmail.com');
  });

  it('compte listé sans relais configuré : refus (fail-closed), aucun envoi', async () => {
    relayEnv({ SMTP_RELAY_PASS: '' });
    await expect(send('admin@gmail.com', '112233')).rejects.toThrow(/Relais SMTP non configuré/);
    expect(sendMail).not.toHaveBeenCalled();
    expect(cap.output()).not.toContain('112233');
  });

  it('OTP_REDIRECT_EMAIL (usage local) reste prioritaire, via le transport par défaut', async () => {
    relayEnv({ OTP_REDIRECT_EMAIL: 'inbox@example.com' });
    await send('admin@gmail.com', '998877');
    expect(createTransport.mock.calls[0][0]).toMatchObject({ host: 'mailpit' });
    expect(sendMail.mock.calls[0][0].to).toBe('inbox@example.com');
  });
});

describe('otp-recipient', () => {
  it('maskEmail ne révèle que la première et la dernière lettre', () => {
    expect(maskEmail('jeanne.dupont@gmail.com')).toBe('j***t@gmail.com');
    expect(maskEmail('ab@x.io')).toBe('a***@x.io');
    expect(maskEmail('pas-une-adresse')).toBe('***');
  });

  it('carte invalide ou paires mal formées ignorées', () => {
    process.env.OTP_RECIPIENT_MAP = 'nimporte;admin@gmail.com=;=x@y.z';
    expect(resolveOtpRecipient('admin@gmail.com')).toEqual({ to: 'admin@gmail.com', channel: 'default' });
  });
});
