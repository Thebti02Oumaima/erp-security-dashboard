/**
 * Tests E2E Playwright — exécutés contre la VRAIE stack Docker
 * (https://localhost via Caddy + Mailpit du profil « test »).
 *
 *   Windows : ..\scripts\e2e.ps1      (démarre la stack, puis lance les tests)
 *   Manuel  : npx playwright test     (stack déjà démarrée)
 *
 * Aucun contournement TLS (ignoreHTTPSErrors reste à false) : le certificat
 * mkcert doit être approuvé par la machine, exactement comme pour l'utilisateur.
 */
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  // Boîte Mailpit partagée + comptes communs : exécution séquentielle
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'https://localhost',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'fr-FR',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
