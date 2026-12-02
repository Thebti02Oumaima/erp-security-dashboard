/**
 * lib/crypto.ts — AES-256-GCM (chiffrement authentifié).
 */
import { decrypt, encrypt } from '@/lib/crypto';

const KEY = 'a'.repeat(64);

beforeEach(() => {
  process.env.MFA_ENCRYPTION_KEY = KEY;
});

describe('encrypt / decrypt', () => {
  it('aller-retour, y compris Unicode', () => {
    for (const plain of ['', 'JBSWY3DPEHPK3PXP', 'sécurité ✓ 🔐']) {
      expect(decrypt(encrypt(plain))).toBe(plain);
    }
  });

  it('format iv:tag:ciphertext (hex) avec IV 96 bits et tag 128 bits', () => {
    const [iv, tag, ct] = encrypt('secret').split(':');
    expect(iv).toMatch(/^[0-9a-f]{24}$/);
    expect(tag).toMatch(/^[0-9a-f]{32}$/);
    expect(ct).toMatch(/^[0-9a-f]+$/);
  });

  it('IV aléatoire : deux chiffrements du même texte diffèrent', () => {
    expect(encrypt('même texte')).not.toBe(encrypt('même texte'));
  });

  it('détecte toute altération du texte chiffré (authentification GCM)', () => {
    const [iv, tag, ct] = encrypt('donnée sensible').split(':');
    const flipped = (ct[0] === '0' ? '1' : '0') + ct.slice(1);
    expect(() => decrypt([iv, tag, flipped].join(':'))).toThrow();
  });

  it('détecte un tag altéré', () => {
    const [iv, tag, ct] = encrypt('x').split(':');
    const badTag = (tag[0] === '0' ? '1' : '0') + tag.slice(1);
    expect(() => decrypt([iv, badTag, ct].join(':'))).toThrow();
  });

  it('échoue avec une autre clé', () => {
    const c = encrypt('x');
    process.env.MFA_ENCRYPTION_KEY = 'b'.repeat(64);
    expect(() => decrypt(c)).toThrow();
  });
});

describe('validation de la clé et du format', () => {
  it('clé absente', () => {
    delete process.env.MFA_ENCRYPTION_KEY;
    expect(() => encrypt('x')).toThrow(/MFA_ENCRYPTION_KEY manquante/);
  });

  it('clé de mauvaise longueur', () => {
    process.env.MFA_ENCRYPTION_KEY = 'abcd';
    expect(() => encrypt('x')).toThrow(/32 octets/);
  });

  it.each(['pas-du-tout', 'a:b', 'a:b:c:d', `${'0'.repeat(10)}:${'0'.repeat(32)}:00`])(
    'format invalide %#',
    (bad) => {
      expect(() => decrypt(bad)).toThrow(/Format de donnée chiffrée invalide/);
    },
  );
});
