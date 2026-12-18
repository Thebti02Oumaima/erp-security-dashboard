/**
 * API d'authentification : request-otp, verify-otp, forgot/reset-password,
 * verrouillage du compte après 5 échecs, absence de codes OTP dans les logs.
 */
jest.mock('@/lib/prisma', () => ({
  prisma: jest.requireActual('../helpers/prisma-mock').createPrismaMock(),
}));
jest.mock('@/lib/mailer', () => ({
  sendOtpEmail: jest.fn(),
  sendPasswordResetEmail: jest.fn(),
}));

import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { sendOtpEmail, sendPasswordResetEmail } from '@/lib/mailer';
import { verifyVerifiedToken } from '@/lib/otp';
import { POST as requestOtp } from '@/app/api/auth/request-otp/route';
import { POST as verifyOtp } from '@/app/api/auth/verify-otp/route';
import { POST as forgotPassword } from '@/app/api/auth/forgot-password/route';
import { POST as resetPassword } from '@/app/api/auth/reset-password/route';
import { resetPrismaMock, type PrismaMock } from '../helpers/prisma-mock';
import { captureConsole, makeRequest, readJson } from '../helpers/http';

const db = prisma as unknown as PrismaMock;
const mailOtp = sendOtpEmail as jest.Mock;
const mailReset = sendPasswordResetEmail as jest.Mock;

const PASSWORD = 'Correct-Pass1';
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4); // coût faible : tests rapides
const PENDING = 'secu_erp_pending_otp';
const GENERIC_RESET_ERROR = 'Code invalide ou expiré. Effectuez une nouvelle demande de réinitialisation.';

function user(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user-1', name: 'Alice', email: 'alice@test.local', passwordHash: PASSWORD_HASH,
    failedLoginAttempts: 0, lockedUntil: null, role: { name: 'ANALYSTE' }, ...overrides,
  };
}
const signed = (id: string) => `${id}.${crypto.createHmac('sha256', process.env.NEXTAUTH_SECRET!).update(id).digest('hex')}`;
const otpRow = (code: string, o: Record<string, unknown> = {}) => ({
  id: 'otp-1', userId: 'user-1', codeHash: bcrypt.hashSync(code, 4),
  expiresAt: new Date(Date.now() + 60_000), attempts: 0, used: false, ...o,
});

let cap: ReturnType<typeof captureConsole>;
beforeEach(() => {
  resetPrismaMock(db);
  mailOtp.mockReset().mockResolvedValue(undefined);
  mailReset.mockReset().mockResolvedValue(undefined);
  db.otpCode.deleteMany.mockResolvedValue({ count: 0 });
  db.otpCode.create.mockResolvedValue({});
  db.user.update.mockResolvedValue({});
  cap = captureConsole();
});
afterEach(() => cap.restore());

/** Aucun code à 6 chiffres envoyé par email ne doit apparaître dans les logs */
function expectNoCodeInLogs(code: string) {
  expect(cap.output()).not.toContain(code);
}

// ─────────────────────────────────────────────────────────────────────────────
describe('POST /api/auth/request-otp', () => {
  it('identifiants valides : OTP généré, envoyé par email, cookie httpOnly signé', async () => {
    db.user.findUnique.mockResolvedValue(user());
    const res = await requestOtp(makeRequest('/api/auth/request-otp', { body: { email: ' Alice@Test.local ', password: PASSWORD } }));

    expect(res.status).toBe(200);
    expect(await readJson(res)).toEqual({ ok: true, email: 'alice@test.local', destination: 'a***e@test.local' });
    expect(db.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { email: 'alice@test.local' } }));
    expect(mailOtp).toHaveBeenCalledWith('alice@test.local', expect.stringMatching(/^\d{6}$/));

    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toContain(`${PENDING}=${signed('user-1')}`);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=strict/i);
    expectNoCodeInLogs(mailOtp.mock.calls[0][1]);
  });

  it.each([
    [{ email: 'a@b.c' }],
    [{ password: 'x' }],
    [{ email: 42, password: 'x' }],
  ])('400 si champs manquants/invalides %j', async (body) => {
    expect((await requestOtp(makeRequest('/api/auth/request-otp', { body }))).status).toBe(400);
  });

  it('400 si JSON invalide', async () => {
    expect((await requestOtp(makeRequest('/api/auth/request-otp', { rawBody: '{oops' }))).status).toBe(400);
  });

  it('email inconnu : 401 générique (anti-énumération), bcrypt quand même exécuté', async () => {
    db.user.findUnique.mockResolvedValue(null);
    const spy = jest.spyOn(bcrypt, 'compare');
    const res = await requestOtp(makeRequest('/api/auth/request-otp', { body: { email: 'ghost@x.tn', password: 'x' } }));
    expect(res.status).toBe(401);
    expect(await readJson(res)).toEqual({ error: 'Email ou mot de passe incorrect.' });
    // Le hash factice a le même coût (12) que les vrais : même temps de réponse
    const hashUsed = spy.mock.calls[0][1] as string;
    expect(bcrypt.getRounds(hashUsed)).toBe(12);
    spy.mockRestore();
    expect(mailOtp).not.toHaveBeenCalled();
  });

  it('mauvais mot de passe : même message que l\'email inconnu', async () => {
    db.user.findUnique.mockResolvedValue(user());
    const res = await requestOtp(makeRequest('/api/auth/request-otp', { body: { email: 'alice@test.local', password: 'wrong' } }));
    expect(res.status).toBe(401);
    expect(await readJson(res)).toEqual({ error: 'Email ou mot de passe incorrect.' });
  });

  it('échec SMTP : 503, et le code n\'est JAMAIS écrit dans les logs', async () => {
    db.user.findUnique.mockResolvedValue(user());
    let sent = '';
    mailOtp.mockImplementation(async (_to: string, code: string) => { sent = code; throw new Error('ECONNREFUSED smtp'); });
    const res = await requestOtp(makeRequest('/api/auth/request-otp', { body: { email: 'alice@test.local', password: PASSWORD } }));
    expect(res.status).toBe(503);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(sent).toMatch(/^\d{6}$/);
    expectNoCodeInLogs(sent);
  });

  it('500 si la génération de l\'OTP échoue', async () => {
    db.user.findUnique.mockResolvedValue(user());
    db.otpCode.create.mockRejectedValue(new Error('db'));
    expect((await requestOtp(makeRequest('/api/auth/request-otp', { body: { email: 'alice@test.local', password: PASSWORD } }))).status).toBe(500);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('verrouillage du compte après 5 échecs', () => {
  const attempt = (password: string) =>
    requestOtp(makeRequest('/api/auth/request-otp', { body: { email: 'alice@test.local', password } }));

  it('les échecs 1 à 4 incrémentent le compteur sans verrouiller', async () => {
    for (let n = 0; n < 4; n++) {
      db.user.findUnique.mockResolvedValueOnce(user({ failedLoginAttempts: n }));
      expect((await attempt('bad')).status).toBe(401);
      expect(db.user.update).toHaveBeenLastCalledWith({
        where: { id: 'user-1' },
        data: { failedLoginAttempts: n + 1, lockedUntil: undefined },
      });
    }
  });

  it('le 5e échec verrouille le compte 15 minutes', async () => {
    db.user.findUnique.mockResolvedValue(user({ failedLoginAttempts: 4 }));
    const before = Date.now();
    expect((await attempt('bad')).status).toBe(401);
    const { data } = db.user.update.mock.calls[0][0];
    expect(data.failedLoginAttempts).toBe(5);
    const lockMs = data.lockedUntil.getTime() - before;
    expect(lockMs).toBeGreaterThanOrEqual(15 * 60_000 - 50);
    expect(lockMs).toBeLessThanOrEqual(15 * 60_000 + 1000);
  });

  it('compte verrouillé : 429 même avec le BON mot de passe, aucun OTP envoyé', async () => {
    db.user.findUnique.mockResolvedValue(user({ failedLoginAttempts: 5, lockedUntil: new Date(Date.now() + 60_000) }));
    const res = await attempt(PASSWORD);
    expect(res.status).toBe(429);
    expect(mailOtp).not.toHaveBeenCalled();
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('verrou expiré : le compteur repart de zéro (un seul échec ne reverrouille pas)', async () => {
    db.user.findUnique.mockResolvedValue(user({ failedLoginAttempts: 5, lockedUntil: new Date(Date.now() - 1000) }));
    expect((await attempt('bad')).status).toBe(401);
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { failedLoginAttempts: 1, lockedUntil: null },
    });
  });

  it('verrou expiré + bon mot de passe : connexion possible', async () => {
    db.user.findUnique.mockResolvedValue(user({ failedLoginAttempts: 5, lockedUntil: new Date(Date.now() - 1000) }));
    expect((await attempt(PASSWORD)).status).toBe(200);
    expect(mailOtp).toHaveBeenCalledTimes(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('POST /api/auth/verify-otp', () => {
  const verify = (body: unknown, cookie: string | null = signed('user-1')) =>
    verifyOtp(makeRequest('/api/auth/verify-otp', { body, cookies: cookie ? { [PENDING]: cookie } : undefined }));

  it('code valide : token éphémère vérifiable, compteurs remis à zéro, cookie effacé', async () => {
    db.otpCode.findFirst.mockResolvedValue(otpRow('482913'));
    db.otpCode.update.mockResolvedValue(otpRow('482913', { attempts: 1 }));
    const res = await verify({ code: '482 913' }); // espaces tolérés
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body).toMatchObject({ ok: true, userId: 'user-1' });
    expect(verifyVerifiedToken('user-1', body.verifiedToken as string)).toBe(true);
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: expect.objectContaining({ failedLoginAttempts: 0, lockedUntil: null }),
    });
    expect(res.headers.get('set-cookie')).toMatch(new RegExp(`${PENDING}=;`));
  });

  it('401 sans cookie de vérification', async () => {
    expect((await verify({ code: '123456' }, null)).status).toBe(401);
  });

  it.each([
    ['signature falsifiée', `user-1.${'0'.repeat(64)}`],
    ['cookie pour un autre utilisateur', `user-2.${signed('user-1').split('.')[1]}`],
    ['sans signature', 'user-1'],
    ['signature non hexadécimale', 'user-1.zz'],
  ])('401 si cookie invalide (%s)', async (_l, cookie) => {
    expect((await verify({ code: '123456' }, cookie)).status).toBe(401);
    expect(db.otpCode.findFirst).not.toHaveBeenCalled();
  });

  it.each([[{}], [{ code: 123456 }], [{ code: '12345' }], [{ code: 'abcdef' }]])('400 si code mal formé %j', async (body) => {
    expect((await verify(body)).status).toBe(400);
  });

  it('400 si JSON invalide', async () => {
    const res = await verifyOtp(makeRequest('/api/auth/verify-otp', { rawBody: 'x', cookies: { [PENDING]: signed('user-1') } }));
    expect(res.status).toBe(400);
  });

  it('code incorrect : 422 avec tentatives restantes', async () => {
    db.otpCode.findFirst.mockResolvedValue(otpRow('482913'));
    db.otpCode.update.mockResolvedValue(otpRow('482913', { attempts: 2 }));
    const res = await verify({ code: '000000' });
    expect(res.status).toBe(422);
    expect(await readJson(res)).toMatchObject({ reason: 'invalid', error: 'Code incorrect. 3 tentative(s) restante(s).' });
  });

  it.each([
    ['used', { used: true }, 401, true],
    ['expired', { expiresAt: new Date(Date.now() - 1) }, 401, false],
    ['max_attempts', { attempts: 5 }, 429, true],
  ])('%s → HTTP %d', async (reason, o, status, clearsCookie) => {
    db.otpCode.findFirst.mockResolvedValue(otpRow('482913', o));
    const res = await verify({ code: '482913' });
    expect(res.status).toBe(status);
    expect((await readJson(res)).reason).toBe(reason);
    expect(Boolean(res.headers.get('set-cookie'))).toBe(clearsCookie);
  });

  it('aucun code en attente → 401', async () => {
    db.otpCode.findFirst.mockResolvedValue(null);
    expect((await verify({ code: '482913' })).status).toBe(401);
  });

  it('renvoi d\'un code (action=resend) sans fuite du code dans les logs', async () => {
    db.user.findUnique.mockResolvedValue(user());
    const res = await verify({ action: 'resend' });
    expect(res.status).toBe(200);
    expectNoCodeInLogs(mailOtp.mock.calls[0][1]);
  });

  it('renvoi : 404 si utilisateur supprimé, 503 si SMTP en échec', async () => {
    db.user.findUnique.mockResolvedValueOnce(null);
    expect((await verify({ action: 'resend' })).status).toBe(404);
    db.user.findUnique.mockResolvedValueOnce(user());
    mailOtp.mockRejectedValueOnce(new Error('smtp'));
    expect((await verify({ action: 'resend' })).status).toBe(503);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('POST /api/auth/forgot-password', () => {
  const forgot = (body: unknown) => forgotPassword(makeRequest('/api/auth/forgot-password', { body }));
  // L'envoi n'est pas attendu par la route (anti-énumération par le temps) :
  // on attend qu'il se termine avant de vérifier.
  const waitForMail = async () => {
    for (let i = 0; i < 100 && mailReset.mock.calls.length === 0; i++) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 20));
  };

  it('email connu : code envoyé ; réponse identique pour un email inconnu', async () => {
    db.user.findUnique.mockResolvedValueOnce(user());
    const known = await readJson(await forgot({ email: 'ALICE@test.local' }));
    await waitForMail();
    expect(mailReset).toHaveBeenCalledWith('alice@test.local', expect.stringMatching(/^\d{6}$/));

    db.user.findUnique.mockResolvedValueOnce(null);
    const unknown = await readJson(await forgot({ email: 'alice@test.local' }));
    await new Promise((r) => setTimeout(r, 100));
    expect(unknown).toEqual(known);
    expect(mailReset).toHaveBeenCalledTimes(1);
  });

  it('la réponse n\'attend pas l\'envoi SMTP (durée indépendante de l\'existence du compte)', async () => {
    db.user.findUnique.mockResolvedValue(user());
    let release: () => void = () => {};
    mailReset.mockImplementation(() => new Promise<void>((r) => { release = r; }));
    const res = await forgot({ email: 'alice@test.local' });
    expect(res.status).toBe(200); // répondu alors que l'envoi est toujours en cours
    await waitForMail();
    release();
  });

  it('SMTP en échec : réponse générique quand même, aucun code dans les logs', async () => {
    db.user.findUnique.mockResolvedValue(user());
    let sent = '';
    mailReset.mockImplementation(async (_t: string, c: string) => { sent = c; throw new Error('smtp'); });
    expect((await forgot({ email: 'alice@test.local' })).status).toBe(200);
    await waitForMail();
    expect(sent).toMatch(/^\d{6}$/);
    expectNoCodeInLogs(sent);
  });

  it.each([[{}], [{ email: '   ' }], [{ email: 1 }]])('400 %j', async (body) => {
    expect((await forgot(body)).status).toBe(400);
  });

  it('400 si JSON invalide', async () => {
    expect((await forgotPassword(makeRequest('/api/auth/forgot-password', { rawBody: '[' }))).status).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('POST /api/auth/reset-password', () => {
  const reset = (body: unknown) => resetPassword(makeRequest('/api/auth/reset-password', { body }));

  it('code valide : nouveau hash bcrypt (coût 12) et compte déverrouillé', async () => {
    db.user.findUnique.mockResolvedValue(user({ failedLoginAttempts: 5, lockedUntil: new Date(Date.now() + 1e6) }));
    db.otpCode.findFirst.mockResolvedValue(otpRow('555111'));
    db.otpCode.update.mockResolvedValue(otpRow('555111', { attempts: 1 }));
    const res = await reset({ email: 'alice@test.local', code: '555111', newPassword: 'Nouveau-Pass9' });
    expect(res.status).toBe(200);
    const { data } = db.user.update.mock.calls[0][0];
    expect(data).toMatchObject({ failedLoginAttempts: 0, lockedUntil: null });
    expect(bcrypt.getRounds(data.passwordHash)).toBe(12);
    expect(await bcrypt.compare('Nouveau-Pass9', data.passwordHash)).toBe(true);
  });

  it.each([
    [{ email: 'a@b.c', code: '1' }],
    [{ email: 'a@b.c', newPassword: 'abcdefg' }],
    [{ email: 'a@b.c', code: '123456', newPassword: '12345' }],
  ])('400 champs manquants / mot de passe trop court %j', async (body) => {
    expect((await reset(body)).status).toBe(400);
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('400 utilisateur inconnu ou code invalide/expiré, mot de passe inchangé', async () => {
    db.user.findUnique.mockResolvedValueOnce(null);
    expect((await reset({ email: 'x@y.z', code: '111111', newPassword: 'abcdefgh' })).status).toBe(400);

    db.user.findUnique.mockResolvedValue(user());
    db.otpCode.findFirst.mockResolvedValue(otpRow('555111'));
    db.otpCode.update.mockResolvedValue(otpRow('555111', { attempts: 1 }));
    expect((await reset({ email: 'alice@test.local', code: '000000', newPassword: 'abcdefgh' })).status).toBe(400);

    db.otpCode.findFirst.mockResolvedValue(otpRow('555111', { expiresAt: new Date(0) }));
    const expired = await reset({ email: 'alice@test.local', code: '555111', newPassword: 'abcdefgh' });
    expect(await readJson(expired)).toEqual({ error: GENERIC_RESET_ERROR });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('anti-énumération : compte inconnu, sans code ou code faux → réponse identique', async () => {
    db.user.findUnique.mockResolvedValueOnce(null);
    const unknown = await reset({ email: 'ghost@x.tn', code: '111111', newPassword: 'abcdefgh' });

    db.user.findUnique.mockResolvedValueOnce(user());
    db.otpCode.findFirst.mockResolvedValueOnce(null);
    const noCode = await reset({ email: 'alice@test.local', code: '111111', newPassword: 'abcdefgh' });

    db.user.findUnique.mockResolvedValueOnce(user());
    db.otpCode.findFirst.mockResolvedValueOnce(otpRow('555111'));
    db.otpCode.update.mockResolvedValueOnce(otpRow('555111', { attempts: 1 }));
    const wrong = await reset({ email: 'alice@test.local', code: '000000', newPassword: 'abcdefgh' });

    for (const r of [unknown, noCode, wrong]) {
      expect(r.status).toBe(400);
      expect(await readJson(r)).toEqual({ error: GENERIC_RESET_ERROR });
    }
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('400 si JSON invalide', async () => {
    expect((await resetPassword(makeRequest('/api/auth/reset-password', { rawBody: '}' }))).status).toBe(400);
  });
});
