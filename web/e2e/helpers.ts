/**
 * Helpers E2E : lecture des codes OTP dans Mailpit (jamais dans les logs de
 * l'application) et connexion complète email + mot de passe + OTP.
 */
import { expect, request, type Page } from '@playwright/test';

export const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';

export interface Account { email: string; password: string }

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variable ${name} manquante (voir scripts/e2e.ps1 ou README « Tests E2E »).`);
  return v;
}

/** Comptes créés par le seed (mêmes valeurs que ADMIN_* / ANALYST_* du .env) */
export const admin = (): Account => ({ email: required('E2E_ADMIN_EMAIL'), password: required('E2E_ADMIN_PASSWORD') });
export const analyst = (): Account => ({ email: required('E2E_ANALYST_EMAIL'), password: required('E2E_ANALYST_PASSWORD') });

interface MailpitSummary { ID: string; Created: string; Subject: string; To: { Address: string }[] }

/**
 * Attend le premier email reçu par `to` APRÈS `since` et en extrait le code à
 * 6 chiffres. Le code n'est jamais affiché ni journalisé par les tests.
 */
export async function waitForOtp(to: string, since: Date, subjectPart = 'Code de vérification'): Promise<string> {
  const api = await request.newContext({ baseURL: MAILPIT_URL });
  try {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const res = await api.get('/api/v1/search', { params: { query: `to:"${to}"`, limit: '20' } });
      expect(res.ok(), `Mailpit injoignable sur ${MAILPIT_URL} (profil « test » démarré ?)`).toBeTruthy();
      const { messages } = (await res.json()) as { messages: MailpitSummary[] };
      const msg = messages
        .filter((m) => new Date(m.Created).getTime() >= since.getTime() - 1000 && m.Subject.includes(subjectPart))
        .sort((a, b) => Date.parse(b.Created) - Date.parse(a.Created))[0];
      if (msg) {
        const full = await api.get(`/api/v1/message/${msg.ID}`);
        const { Text } = (await full.json()) as { Text: string };
        const code = /\b(\d{6})\b/.exec(Text)?.[1];
        if (code) return code;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(
      `Aucun email OTP reçu pour ${to} dans Mailpit. Vérifiez SMTP_HOST=mailpit et OTP_REDIRECT_EMAIL vide.`,
    );
  } finally {
    await api.dispose();
  }
}

/** Saisit email + mot de passe, récupère l'OTP dans Mailpit, valide → /dashboard */
export async function login(page: Page, account: Account): Promise<void> {
  await page.goto('/login');
  await page.locator('#login-email').fill(account.email);
  await page.locator('#login-password').fill(account.password);
  const since = new Date();
  await page.locator('#login-submit-btn').click();
  await expect(page).toHaveURL(/\/verify-otp/);

  const code = await waitForOtp(account.email, since);
  await fillOtp(page, code);
  await page.getByRole('button', { name: /Valider le code/ }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

export async function fillOtp(page: Page, code: string): Promise<void> {
  const inputs = page.locator('input[inputmode="numeric"]');
  await expect(inputs).toHaveCount(6);
  for (let i = 0; i < 6; i++) await inputs.nth(i).fill(code[i]);
}

export async function logout(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Menu utilisateur' }).click();
  await page.getByRole('button', { name: /Déconnexion/ }).click();
  await expect(page).toHaveURL(/\/login/);
}

/** Identifiant unique pour les comptes créés par les tests (e2e-…@e2e.local) */
export const uniqueEmail = () => `e2e-${Date.now()}-${Math.floor(Math.random() * 1e4)}@e2e.local`;
