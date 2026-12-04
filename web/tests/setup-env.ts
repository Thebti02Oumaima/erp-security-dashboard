/**
 * Variables d'environnement FACTICES pour les tests (aucun secret réel).
 * Chargé avant chaque fichier de test (jest.config.js → setupFiles).
 */
process.env.NEXTAUTH_SECRET = 'test-secret-for-jest-only';
process.env.NEXTAUTH_URL = 'https://localhost';
process.env.LOG_INTEGRITY_SECRET = 'test-hmac-secret';
process.env.N8N_WEBHOOK_SECRET = 'test-webhook-secret';
process.env.AI_INTERNAL_API_KEY = 'test-internal-key';
process.env.MFA_ENCRYPTION_KEY = 'a'.repeat(64);
process.env.AI_MODE = 'mock';
