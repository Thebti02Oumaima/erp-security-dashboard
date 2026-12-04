/**
 * lib/crypto.ts
 * Chiffrement/déchiffrement symétrique (AES-256-GCM) pour les données
 * sensibles stockées en base — notamment le secret TOTP (mfaSecret).
 *
 * La clé de chiffrement (MFA_ENCRYPTION_KEY) doit être :
 *  - une chaîne hexadécimale de 64 caractères (= 32 octets / 256 bits)
 *  - générée une seule fois, hors du code : `openssl rand -hex 32`
 *  - stockée uniquement en variable d'environnement (jamais commit),
 *    idéalement dans un coffre-fort de secrets (Vault, AWS KMS, etc.)
 *  - différente du secret utilisé pour signer les JWT NextAuth
 */
import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96 bits, recommandé pour GCM
const AUTH_TAG_LENGTH = 16;

function getKey(): Buffer {
    const keyHex = process.env.MFA_ENCRYPTION_KEY;

    if (!keyHex) {
        throw new Error(
            'MFA_ENCRYPTION_KEY manquante. Générez-la avec `openssl rand -hex 32` et ajoutez-la aux variables d\'environnement.'
        );
    }

    const key = Buffer.from(keyHex, 'hex');

    if (key.length !== 32) {
        throw new Error('MFA_ENCRYPTION_KEY invalide : 32 octets (64 caractères hex) attendus.');
    }

    return key;
}

/**
 * Chiffre une chaîne en clair.
 * Format de sortie : "iv:authTag:ciphertext" (tout en hex), stockable tel quel en base.
 */
export function encrypt(plainText: string): string {
    const key = getKey();
    const iv = crypto.randomBytes(IV_LENGTH);

    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return [iv.toString('hex'), authTag.toString('hex'), encrypted.toString('hex')].join(':');
}

/**
 * Déchiffre une chaîne produite par `encrypt`.
 * Lève une erreur si le tag d'authentification ne correspond pas
 * (donnée corrompue ou altérée).
 */
export function decrypt(cipherText: string): string {
    const key = getKey();
    const parts = cipherText.split(':');

    if (parts.length !== 3) {
        throw new Error('Format de donnée chiffrée invalide.');
    }

    const [ivHex, authTagHex, encryptedHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');

    if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
        throw new Error('Format de donnée chiffrée invalide.');
    }

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
        decipher.update(Buffer.from(encryptedHex, 'hex')),
        decipher.final(),
    ]);

    return decrypted.toString('utf8');
}