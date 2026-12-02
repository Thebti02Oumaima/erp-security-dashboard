/**
 * prisma/seed.ts
 * Crée les données initiales : rôles, utilisateurs et 250 logs fictifs variés.
 * Commande : npm run db:seed
 *
 * ⚠️ Les identifiants admin/analyste sont lus depuis les variables d'environnement
 * (ADMIN_EMAIL, ADMIN_PASSWORD, ANALYST_EMAIL, ANALYST_PASSWORD dans .env).
 * Aucun email ni mot de passe en clair n'est écrit dans ce fichier.
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// ── Données de référence ──────────────────────

const USERS_DATA = [
  { ref: 'm.ben-amor', name: 'Mohamed Ben Amor', email: 'mohamed.benamor@erp-corp.tn', role: 'ADMIN' },
  { ref: 'a.chaouch', name: 'Amine Chaouch', email: 'amine.chaouch@erp-corp.tn', role: 'ANALYSTE' },
  { ref: 's.ben-ali', name: 'Sara Ben Ali', email: 'sara.benali@erp-corp.tn', role: 'ANALYSTE' },
  { ref: 'y.trabelsi', name: 'Youssef Trabelsi', email: 'youssef.trabelsi@erp-corp.tn', role: 'ANALYSTE' },
  { ref: 'm.driss', name: 'Meriem Driss', email: 'meriem.driss@erp-corp.tn', role: 'ANALYSTE' },
  { ref: 'k.mansouri', name: 'Khalil Mansouri', email: 'khalil.mansouri@erp-corp.tn', role: 'ANALYSTE' },
  { ref: 'svc-billing', name: 'Service Facturation', email: 'svc-billing@erp-corp.tn', role: 'ANALYSTE' },
  { ref: 'svc-hr', name: 'Service RH', email: 'svc-hr@erp-corp.tn', role: 'ANALYSTE' },
];

const IPS = [
  '192.168.1.45', '192.168.1.12', '10.0.4.12',
  '41.226.12.8',  // Tunisie
  '203.0.113.7',  // IP de doc (suspecte)
  '185.220.101.5', // Tor exit node
  '91.108.4.0',   // Telegram infra (suspecte)
  '10.0.0.1',
];

const ENDPOINTS = [
  '/api/auth/login', '/api/auth/logout',
  '/api/invoices', '/api/invoices/export',
  '/api/employees', '/api/employees/export',
  '/api/stock', '/api/reports',
  '/api/admin/users', '/api/admin/roles',
  '/api/payroll', '/api/payroll/run',
];

type SeedLog = {
  type: string;
  sourceIp: string;
  userRef: string;
  status: string;
  severity: string;
  timestamp: Date;
  rawData: object;
};

function randomFrom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(randomInt(0, 23), randomInt(0, 59), randomInt(0, 59));
  return d;
}

function buildLogs(): SeedLog[] {
  const logs: SeedLog[] = [];

  // ── 1. Connexions normales (60 logs) ──
  for (let i = 0; i < 60; i++) {
    logs.push({
      type: 'login_attempt',
      sourceIp: randomFrom(['192.168.1.45', '192.168.1.12', '10.0.4.12', '10.0.0.1']),
      userRef: randomFrom(USERS_DATA).ref,
      status: 'success',
      severity: 'info',
      timestamp: daysAgo(randomInt(0, 7)),
      rawData: { endpoint: '/api/auth/login', userAgent: 'Mozilla/5.0', country: 'TN' },
    });
  }

  // ── 2. Connexions échouées (30 logs — certaines groupées = brute-force) ──
  for (let i = 0; i < 30; i++) {
    logs.push({
      type: 'login_failed',
      sourceIp: randomFrom(IPS),
      userRef: randomFrom(USERS_DATA).ref,
      status: 'failed',
      severity: i < 5 ? 'high' : 'medium',
      timestamp: daysAgo(randomInt(0, 3)),
      rawData: {
        endpoint: '/api/auth/login',
        attempt: randomInt(1, 5),
        reason: 'invalid_password',
      },
    });
  }

  // ── 3. Brute-force simulé depuis IP suspecte (10 logs rapprochés) ──
  const bruteForceTime = new Date();
  bruteForceTime.setHours(3, 0, 0, 0);
  bruteForceTime.setDate(bruteForceTime.getDate() - 1);
  for (let i = 0; i < 10; i++) {
    const t = new Date(bruteForceTime.getTime() + i * 30000);
    logs.push({
      type: 'login_failed',
      sourceIp: '185.220.101.5',
      userRef: 'm.ben-amor',
      status: 'failed',
      severity: 'critical',
      timestamp: t,
      rawData: { endpoint: '/api/auth/login', attempt: i + 1, reason: 'invalid_password', country: 'RU' },
    });
  }

  // ── 4. Appels API normaux (50 logs) ──
  for (let i = 0; i < 50; i++) {
    logs.push({
      type: 'api_call',
      sourceIp: randomFrom(['192.168.1.45', '192.168.1.12', '10.0.4.12']),
      userRef: randomFrom(USERS_DATA).ref,
      status: 'ok',
      severity: 'info',
      timestamp: daysAgo(randomInt(0, 7)),
      rawData: {
        endpoint: randomFrom(ENDPOINTS.filter(e => !e.includes('export') && !e.includes('admin'))),
        method: randomFrom(['GET', 'POST', 'PUT']),
        statusCode: 200,
        durationMs: randomInt(30, 500),
      },
    });
  }

  // ── 5. Appels API non autorisés (20 logs) ──
  for (let i = 0; i < 20; i++) {
    logs.push({
      type: 'api_unauthorized',
      sourceIp: randomFrom(['41.226.12.8', '203.0.113.7', '91.108.4.0']),
      userRef: randomFrom(USERS_DATA).ref,
      status: 'unauthorized',
      severity: i < 5 ? 'critical' : 'high',
      timestamp: daysAgo(randomInt(0, 5)),
      rawData: {
        endpoint: randomFrom(['/api/admin/users', '/api/admin/roles', '/api/payroll/run']),
        method: 'GET',
        statusCode: 403,
        reason: 'insufficient_permissions',
      },
    });
  }

  // ── 6. Erreurs serveur (25 logs) ──
  for (let i = 0; i < 25; i++) {
    logs.push({
      type: 'server_error',
      sourceIp: randomFrom(IPS),
      userRef: randomFrom(USERS_DATA).ref,
      status: 'error_500',
      severity: 'medium',
      timestamp: daysAgo(randomInt(0, 7)),
      rawData: {
        endpoint: randomFrom(ENDPOINTS),
        statusCode: 500,
        message: randomFrom([
          'Internal Server Error',
          'Database connection timeout',
          'Unhandled exception in payroll module',
          'Memory limit exceeded',
        ]),
      },
    });
  }

  // ── 7. Exports de données suspects (15 logs) ──
  for (let i = 0; i < 15; i++) {
    logs.push({
      type: 'data_export',
      sourceIp: randomFrom(['41.226.12.8', '192.168.1.45']),
      userRef: randomFrom(['s.ben-ali', 'y.trabelsi', 'svc-billing']),
      status: 'success',
      severity: i < 5 ? 'high' : 'medium',
      timestamp: daysAgo(randomInt(0, 4)),
      rawData: {
        endpoint: randomFrom(['/api/employees/export', '/api/invoices/export', '/api/payroll']),
        method: 'GET',
        exportedRows: randomInt(500, 50000),
        format: 'csv',
      },
    });
  }

  // ── 8. Activités inhabituelles (15 logs) ──
  for (let i = 0; i < 15; i++) {
    logs.push({
      type: 'unusual_activity',
      sourceIp: randomFrom(['203.0.113.7', '91.108.4.0']),
      userRef: randomFrom(USERS_DATA).ref,
      status: 'warning',
      severity: 'high',
      timestamp: daysAgo(randomInt(0, 3)),
      rawData: {
        description: randomFrom([
          'Login from unusual country: CN',
          'Access at unusual hour (02:37)',
          'Multiple endpoints accessed in 5s',
          'User-Agent changed mid-session',
        ]),
      },
    });
  }

  // ── 9. Changements de permissions (5 logs) ──
  for (let i = 0; i < 5; i++) {
    logs.push({
      type: 'permission_change',
      sourceIp: '192.168.1.12',
      userRef: 'm.ben-amor',
      status: 'success',
      severity: 'medium',
      timestamp: daysAgo(randomInt(0, 14)),
      rawData: {
        targetUser: randomFrom(USERS_DATA).ref,
        oldRole: 'ANALYSTE',
        newRole: 'ADMIN',
        reason: 'Promotion validée par DRH',
      },
    });
  }

  return logs;
}

async function main() {
  console.log('🌱 Seeding database...');

  // ── Rôles ──
  const adminRole = await prisma.role.upsert({
    where: { name: 'ADMIN' },
    update: {},
    create: {
      name: 'ADMIN',
      permissions: ['read', 'write', 'delete', 'manage_users', 'view_ai', 'manage_alerts'],
    },
  });

  const analysteRole = await prisma.role.upsert({
    where: { name: 'ANALYSTE' },
    update: {},
    create: {
      name: 'ANALYSTE',
      permissions: ['read', 'view_ai'],
    },
  });

  // Rôle EMPLOYE (lecture seule) — également créable via /api/admin/users
  await prisma.role.upsert({
    where: { name: 'EMPLOYE' },
    update: {},
    create: { name: 'EMPLOYE', permissions: ['read'] },
  });

  console.log('✅ Roles created');

  // ── Utilisateurs Dashboard (identifiants lus depuis .env, jamais en dur) ──
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  const analystEmail = process.env.ANALYST_EMAIL;
  const analystPassword = process.env.ANALYST_PASSWORD;

  if (!adminEmail || !adminPassword || !analystEmail || !analystPassword) {
    throw new Error(
      '❌ Variables manquantes dans .env : ADMIN_EMAIL, ADMIN_PASSWORD, ANALYST_EMAIL, ANALYST_PASSWORD sont requises.'
    );
  }

  // MFA = code OTP par email (lib/otp.ts). Aucun secret TOTP n'est généré
  // ni affiché : l'ancien seed imprimait le secret en clair dans la console.
  const adminUser = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      passwordHash: await bcrypt.hash(adminPassword, 12),
      mfaEnabled: true,
    },
    create: {
      name: 'Admin Principal',
      email: adminEmail,
      passwordHash: await bcrypt.hash(adminPassword, 12),
      roleId: adminRole.id,
      mfaEnabled: true,
    },
  });

  await prisma.user.upsert({
    where: { email: analystEmail },
    update: { passwordHash: await bcrypt.hash(analystPassword, 12) },
    create: {
      name: 'Analyste Sécurité',
      email: analystEmail,
      passwordHash: await bcrypt.hash(analystPassword, 12),
      roleId: analysteRole.id,
      mfaEnabled: false,
    },
  });

  console.log('✅ Dashboard users created/updated (identifiants lus depuis .env, non affichés)');

  // ── Logs fictifs ──
  const logs = buildLogs();

  for (let i = 0; i < logs.length; i += 50) {
    const batch = logs.slice(i, i + 50);
    await prisma.log.createMany({ data: batch, skipDuplicates: true });
  }

  console.log(`✅ ${logs.length} fake logs inserted`);

  // ── Alertes sur les logs critiques ──
  const criticalLogs = await prisma.log.findMany({
    where: { severity: 'critical' },
    take: 15,
  });

  for (const log of criticalLogs) {
    await prisma.alert.create({
      data: {
        logId: log.id,
        severity: 'critical',
        status: 'nouvelle',
        title: log.type === 'login_failed'
          ? `Brute-force détecté — ${log.userRef}`
          : `Accès non autorisé — ${log.userRef}`,
        description: `IP source : ${log.sourceIp} | Statut : ${log.status}`,
      },
    });
  }

  // Alertes high
  const highLogs = await prisma.log.findMany({
    where: { severity: 'high' },
    take: 10,
  });

  for (const log of highLogs) {
    await prisma.alert.create({
      data: {
        logId: log.id,
        severity: 'high',
        status: 'nouvelle',
        title: `Activité suspecte — ${log.type}`,
        description: `Utilisateur : ${log.userRef} | IP : ${log.sourceIp}`,
      },
    });
  }

  console.log('✅ Alerts created for critical and high logs');

  // ── Audit trail ──
  await prisma.auditTrail.create({
    data: {
      userId: adminUser.id,
      action: 'SEED',
      target: 'database',
      metadata: { logsCount: logs.length },
    },
  });

  console.log('🎉 Seed complete!');
}

main()
  .catch((e) => {
    console.error('❌ Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });