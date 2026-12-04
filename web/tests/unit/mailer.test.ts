/**
 * lib/mailer.ts — transport SMTP (vrai fournisseur ou Mailpit) et absence
 * de tout code OTP dans les logs, y compris quand SMTP n'est pas configuré.
 */
const sendMail = jest.fn();
const createTransport = jest.fn((_opts: Record<string, unknown>) => ({ sendMail }));
jest.mock('nodemailer', () => ({ __esModule: true, default: { createTransport: (o: Record<string, unknown>) => createTransport(o) } }));

import { sendOtpEmail, sendPasswordResetEmail } from '@/lib/mailer';
import { captureConsole } from '../helpers/http';

const SMTP_KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'OTP_REDIRECT_EMAIL'];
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
