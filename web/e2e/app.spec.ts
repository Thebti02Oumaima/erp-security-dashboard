/**
 * Parcours E2E principaux contre la stack Docker réelle.
 */
import { expect, test } from '@playwright/test';
import { admin, analyst, fillOtp, login, logout, uniqueEmail, waitForOtp } from './helpers';

test.describe('Authentification par OTP email', () => {
  test('un mauvais mot de passe ne déclenche aucun OTP', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#login-email').fill(admin().email);
    await page.locator('#login-password').fill('mauvais-mot-de-passe');
    await page.locator('#login-submit-btn').click();
    await expect(page.getByText('Email ou mot de passe incorrect.')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('un code OTP erroné est refusé', async ({ page }) => {
    const { email, password } = analyst();
    await page.goto('/login');
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(password);
    const since = new Date();
    await page.locator('#login-submit-btn').click();
    await expect(page).toHaveURL(/\/verify-otp/);
    const real = await waitForOtp(email, since);
    const wrong = real === '000000' ? '111111' : '000000';
    await fillOtp(page, wrong);
    await page.getByRole('button', { name: /Valider le code/ }).click();
    await expect(page.getByText(/Code incorrect/)).toBeVisible();
    await expect(page).toHaveURL(/\/verify-otp/);
  });

  test('connexion complète puis chargement des KPI du tableau de bord', async ({ page }) => {
    const stats = page.waitForResponse((r) => r.url().includes('/api/dashboard/stats') && r.request().method() === 'GET');
    await login(page, admin());
    const res = await stats;
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.stats).toEqual(expect.objectContaining({
      totalConnections: expect.any(Number),
      activeAlerts: expect.any(Number),
      riskScore: expect.any(Number),
    }));
  });

  test('sans session, les pages protégées redirigent vers /login', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('Pages du tableau de bord', () => {
  for (const [path, api] of [
    ['/alerts', '/api/alerts'],
    ['/logs', '/api/logs'],
    ['/ai-analysis', '/api/ai/analyze'],
  ] as const) {
    test(`${path} se charge sans 404 et son API répond 200`, async ({ page }) => {
      await login(page, analyst());
      const apiRes = page.waitForResponse((r) => r.url().includes(api) && r.request().method() === 'GET');
      const nav = await page.goto(path);
      expect(nav?.status()).toBe(200);
      expect((await apiRes).status()).toBe(200);
      await expect(page.getByText(/This page could not be found/i)).toHaveCount(0);
    });
  }
});

test.describe('Contrôle d\'accès par rôle', () => {
  test('un ANALYSTE ne peut accéder ni aux paramètres ni à la gestion des utilisateurs', async ({ page }) => {
    await login(page, analyst());
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/dashboard/); // redirigé par le middleware

    const users = await page.request.get('/api/admin/users');
    expect(users.status()).toBe(403);

    const create = await page.request.post('/api/admin/users', {
      headers: { origin: new URL(page.url()).origin },
      data: { name: 'Intrus', email: uniqueEmail(), password: 'Passw0rd!', role: 'ADMIN' },
    });
    expect(create.status()).toBe(403);

    const settings = await page.request.post('/api/settings', {
      headers: { origin: new URL(page.url()).origin },
      data: { aiMode: 'mock' },
    });
    expect(settings.status()).toBe(403);
  });
});

test.describe.serial('Cycle de vie d\'un compte', () => {
  const account = { email: uniqueEmail(), password: 'Temp-Pass-123' };
  const newPassword = 'Nouveau-Pass-456';

  test('un ADMIN crée un utilisateur depuis les paramètres', async ({ page }) => {
    await login(page, admin());
    await page.goto('/settings');
    await page.getByRole('button', { name: /Ajouter un utilisateur/ }).click();
    await page.getByPlaceholder('Nom complet').fill('Utilisateur E2E');
    await page.getByPlaceholder('Adresse email').fill(account.email);
    await page.getByPlaceholder('Mot de passe temporaire').fill(account.password);
    await page.locator('select').filter({ hasText: 'Employé' }).selectOption('ANALYSTE');

    const created = page.waitForResponse((r) => r.url().endsWith('/api/admin/users') && r.request().method() === 'POST');
    await page.getByRole('button', { name: /Créer le compte/ }).click();
    expect((await created).status()).toBe(201);
    await expect(page.getByText(account.email)).toBeVisible();
  });

  test('le nouvel utilisateur se connecte et change son mot de passe', async ({ page }) => {
    await login(page, account);
    await page.goto('/profile');
    await page.locator('#current-password').fill(account.password);
    await page.locator('#new-password').fill(newPassword);
    await page.locator('#confirm-password').fill(newPassword);
    const changed = page.waitForResponse((r) => r.url().endsWith('/api/profile') && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Mettre à jour le mot de passe' }).click();
    expect((await changed).status()).toBe(200);
    await expect(page.getByText('Mot de passe mis à jour avec succès')).toBeVisible();
  });

  test('déconnexion, puis l\'ancien mot de passe est refusé et le nouveau accepté', async ({ page }) => {
    await login(page, { email: account.email, password: newPassword });
    await logout(page);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/); // session détruite

    await page.locator('#login-email').fill(account.email);
    await page.locator('#login-password').fill(account.password);
    await page.locator('#login-submit-btn').click();
    await expect(page.getByText('Email ou mot de passe incorrect.')).toBeVisible();

    await login(page, { email: account.email, password: newPassword });
  });
});
