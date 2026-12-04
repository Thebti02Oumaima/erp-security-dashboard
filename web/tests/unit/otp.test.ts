/**
 * lib/otp.ts — génération, persistance (hash), expiration, usage unique,
 * limite de tentatives et token éphémère post-OTP.
 */
jest.mock('@/lib/prisma', () => ({
  prisma: jest.requireActual('../helpers/prisma-mock').createPrismaMock(),
}));

import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import {
  OTP_MAX_ATTEMPTS,
  createOtpForUser,
  generateOtpCode,
  generateVerifiedToken,
  validateOtpCode,
  verifyVerifiedToken,
} from '@/lib/otp';
import { resetPrismaMock, type PrismaMock } from '../helpers/prisma-mock';

const db = prisma as unknown as PrismaMock;

function otpRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'otp-1',
    userId: 'user-1',
    codeHash: bcrypt.hashSync('123456', 4),
    expiresAt: new Date(Date.now() + 60_000),
    attempts: 0,
    used: false,
    createdAt: new Date(),
    ...overrides,
  };
}

beforeEach(() => resetPrismaMock(db));
afterEach(() => jest.useRealTimers());

describe('generateOtpCode', () => {
  it('produit toujours 6 chiffres dans [100000, 999999]', () => {
    for (let i = 0; i < 5000; i++) {
      const code = generateOtpCode();
      expect(code).toMatch(/^\d{6}$/);
      const n = Number(code);
      expect(n).toBeGreaterThanOrEqual(100_000);
      expect(n).toBeLessThanOrEqual(999_999);
    }
  });

  it('est imprévisible (quasi aucune collision sur 2000 tirages)', () => {
    const codes = new Set(Array.from({ length: 2000 }, generateOtpCode));
    // Espace de 900 000 valeurs : ~2 collisions attendues au maximum
    expect(codes.size).toBeGreaterThan(1990);
  });
});

describe('createOtpForUser', () => {
  it('supprime les anciens codes, ne stocke qu\'un hash bcrypt et expire à 5 min', async () => {
    db.otpCode.deleteMany.mockResolvedValue({ count: 2 });
    db.otpCode.create.mockResolvedValue({});
    const before = Date.now();

    const code = await createOtpForUser('user-1');

    expect(db.otpCode.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    const { data } = db.otpCode.create.mock.calls[0][0];
    expect(data.userId).toBe('user-1');
    expect(data.codeHash).not.toContain(code); // jamais en clair
    expect(await bcrypt.compare(code, data.codeHash)).toBe(true);
    const ttl = data.expiresAt.getTime() - before;
    expect(ttl).toBeGreaterThanOrEqual(5 * 60_000 - 50);
    expect(ttl).toBeLessThanOrEqual(5 * 60_000 + 1000);
    // L'ancien code est supprimé AVANT la création du nouveau
    expect(db.otpCode.deleteMany.mock.invocationCallOrder[0])
      .toBeLessThan(db.otpCode.create.mock.invocationCallOrder[0]);
  });
});

describe('validateOtpCode', () => {
  it('not_found si aucun code', async () => {
    db.otpCode.findFirst.mockResolvedValue(null);
    await expect(validateOtpCode('user-1', '123456')).resolves.toEqual({ ok: false, reason: 'not_found' });
  });

  it('used si le code a déjà servi (usage unique)', async () => {
    db.otpCode.findFirst.mockResolvedValue(otpRow({ used: true }));
    await expect(validateOtpCode('user-1', '123456')).resolves.toEqual({ ok: false, reason: 'used' });
    expect(db.otpCode.update).not.toHaveBeenCalled();
  });

  it('expired si la date d\'expiration est passée', async () => {
    db.otpCode.findFirst.mockResolvedValue(otpRow({ expiresAt: new Date(Date.now() - 1) }));
    await expect(validateOtpCode('user-1', '123456')).resolves.toEqual({ ok: false, reason: 'expired' });
  });

  it(`max_attempts après ${OTP_MAX_ATTEMPTS} tentatives`, async () => {
    db.otpCode.findFirst.mockResolvedValue(otpRow({ attempts: OTP_MAX_ATTEMPTS }));
    await expect(validateOtpCode('user-1', '123456')).resolves.toEqual({ ok: false, reason: 'max_attempts' });
    expect(db.otpCode.update).not.toHaveBeenCalled();
  });

  it('invalid : incrémente les tentatives AVANT la comparaison et renvoie le reste', async () => {
    db.otpCode.findFirst.mockResolvedValue(otpRow({ attempts: 1 }));
    db.otpCode.update.mockResolvedValue(otpRow({ attempts: 2 }));
    const res = await validateOtpCode('user-1', '000000');
    expect(res).toEqual({ ok: false, reason: 'invalid', attemptsLeft: OTP_MAX_ATTEMPTS - 2 });
    expect(db.otpCode.update).toHaveBeenCalledWith({
      where: { id: 'otp-1' },
      data: { attempts: { increment: 1 } },
    });
    expect(db.otpCode.update).toHaveBeenCalledTimes(1); // pas marqué « used »
  });

  it('attemptsLeft ne descend jamais sous 0', async () => {
    db.otpCode.findFirst.mockResolvedValue(otpRow({ attempts: 4 }));
    db.otpCode.update.mockResolvedValue(otpRow({ attempts: 9 }));
    const res = await validateOtpCode('user-1', '000000');
    expect(res).toMatchObject({ reason: 'invalid', attemptsLeft: 0 });
  });

  it('succès : le code est invalidé (used=true) — un second usage échoue', async () => {
    const row = otpRow();
    db.otpCode.findFirst.mockResolvedValueOnce(row);
    db.otpCode.update.mockResolvedValue({ ...row, attempts: 1 });

    await expect(validateOtpCode('user-1', '123456')).resolves.toEqual({ ok: true });
    expect(db.otpCode.update).toHaveBeenLastCalledWith({ where: { id: 'otp-1' }, data: { used: true } });

    db.otpCode.findFirst.mockResolvedValueOnce({ ...row, used: true });
    await expect(validateOtpCode('user-1', '123456')).resolves.toEqual({ ok: false, reason: 'used' });
  });
});

describe('token éphémère post-OTP', () => {
  it('valide dans la fenêtre courante et la précédente (≤ 60 s)', () => {
    jest.useFakeTimers({ now: new Date('2026-01-01T00:00:10Z') });
    const token = generateVerifiedToken('user-1');
    expect(verifyVerifiedToken('user-1', token)).toBe(true);
    jest.setSystemTime(new Date('2026-01-01T00:00:40Z')); // fenêtre suivante
    expect(verifyVerifiedToken('user-1', token)).toBe(true);
  });

  it('expire après deux fenêtres de 30 s', () => {
    jest.useFakeTimers({ now: new Date('2026-01-01T00:00:10Z') });
    const token = generateVerifiedToken('user-1');
    jest.setSystemTime(new Date('2026-01-01T00:01:05Z'));
    expect(verifyVerifiedToken('user-1', token)).toBe(false);
  });

  it('est lié à l\'utilisateur et au secret', () => {
    const token = generateVerifiedToken('user-1');
    expect(verifyVerifiedToken('user-2', token)).toBe(false);
    const saved = process.env.NEXTAUTH_SECRET;
    process.env.NEXTAUTH_SECRET = 'autre-secret';
    try {
      expect(verifyVerifiedToken('user-1', token)).toBe(false);
    } finally {
      process.env.NEXTAUTH_SECRET = saved;
    }
  });

  it.each(['', 'zz', 'a'.repeat(63), 'g'.repeat(64)])('rejette un token malformé %#', (bad) => {
    expect(verifyVerifiedToken('user-1', bad)).toBe(false);
  });
});
