/**
 * lib/ai-mock.ts
 * Moteur d'analyse IA simulé — retourne des résultats réalistes
 * sans appel réseau. Remplacer analyzeWithAI() par la vraie implémentation
 * OpenAI/Ollama quand disponible.
 */
import type { Log, AIAnalysisResult, DetectedPattern, Severity } from '@/types';

// ── Seuils de détection ───────────────────────
const BRUTE_FORCE_THRESHOLD = 5;   // échecs depuis même IP en < 5 min
const UNUSUAL_HOUR_RANGE = [0, 5]; // heures suspectes (minuit–5h)
const MASS_EXPORT_ROWS = 10000;
const API_BURST_THRESHOLD = 10;  // appels en < 1 minute

function scoreSeverity(s: Severity): number {
  return { critical: 40, high: 25, medium: 10, low: 3, info: 1 }[s] ?? 0;
}

function clamp(val: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Neutralise les tentatives de prompt injection dans les données utilisateur
 * (userRef, valeurs issues de rawData, etc.) avant de les inclure dans un
 * texte généré — description de pattern, summary, ou futur prompt LLM réel.
 * Toute donnée qui provient d'un payload externe (n8n, formulaire, API) doit
 * passer par cette fonction avant interpolation, jamais interpolée brute.
 */
function sanitizeForPrompt(text: string): string {
  return text
    .replace(/ignore (previous|all) instructions/gi, '[filtered]')
    .replace(/system\s*:/gi, '[filtered]')
    .slice(0, 500); // longueur bornée
}

/** Applique sanitizeForPrompt à une liste de chaînes (ex: userRef, IPs) */
function sanitizeList(values: string[]): string[] {
  return values.map((v) => sanitizeForPrompt(v));
}

/**
 * Analyse un lot de logs et retourne un rapport d'anomalies.
 * Version mock — logique déterministe basée sur les données réelles.
 */
export async function analyzeWithAI(logs: Log[]): Promise<AIAnalysisResult> {
  const patterns: DetectedPattern[] = [];

  // ── 1. Détection brute-force ──────────────────
  const failsByIp = new Map<string, { count: number; users: Set<string>; times: Date[] }>();

  for (const log of logs) {
    if (log.type === 'login_failed' || log.status === 'failed') {
      const key = log.sourceIp;
      const entry = failsByIp.get(key) ?? { count: 0, users: new Set(), times: [] };
      entry.count++;
      if (log.userRef) entry.users.add(log.userRef);
      entry.times.push(new Date(log.timestamp));
      failsByIp.set(key, entry);
    }
  }

  for (const [ip, data] of Array.from(failsByIp.entries())) {
    if (data.count >= BRUTE_FORCE_THRESHOLD) {
      patterns.push({
        type: 'BRUTE_FORCE',
        description: `${data.count} tentatives de connexion échouées détectées depuis l'IP ${sanitizeForPrompt(ip)}.`,
        affectedUsers: sanitizeList(Array.from(data.users)),
        affectedIps: [ip],
        severity: data.count >= 10 ? 'critical' : 'high',
        confidence: Math.min(0.95, 0.6 + data.count * 0.03),
        count: data.count,
      });
    }
  }

  // ── 2. Accès heures inhabituelles ─────────────
  const unusualHourLogs = logs.filter((l) => {
    const h = new Date(l.timestamp).getHours();
    return h >= UNUSUAL_HOUR_RANGE[0] && h <= UNUSUAL_HOUR_RANGE[1];
  });

  if (unusualHourLogs.length >= 3) {
    const users = Array.from(new Set(unusualHourLogs.map((l) => l.userRef).filter(Boolean))) as string[];
    const ips = Array.from(new Set(unusualHourLogs.map((l) => l.sourceIp)));
    patterns.push({
      type: 'UNUSUAL_HOURS',
      description: `${unusualHourLogs.length} événements détectés entre minuit et 5h du matin.`,
      affectedUsers: sanitizeList(users),
      affectedIps: ips,
      severity: 'medium',
      confidence: 0.75,
      count: unusualHourLogs.length,
    });
  }

  // ── 3. Accès admin non autorisé ───────────────
  const adminLogs = logs.filter(
    (l) => l.type === 'api_unauthorized' && JSON.stringify(l.rawData ?? {}).includes('/admin'),
  );

  if (adminLogs.length > 0) {
    const users = Array.from(new Set(adminLogs.map((l) => l.userRef).filter(Boolean))) as string[];
    const ips = Array.from(new Set(adminLogs.map((l) => l.sourceIp)));
    patterns.push({
      type: 'UNAUTHORIZED_ADMIN_ACCESS',
      description: `${adminLogs.length} tentatives d'accès aux routes admin sans permissions suffisantes.`,
      affectedUsers: sanitizeList(users),
      affectedIps: ips,
      severity: 'critical',
      confidence: 0.98,
      count: adminLogs.length,
    });
  }

  // ── 4. Export massif de données ───────────────
  const exportLogs = logs.filter((l) => {
    const rows = (l.rawData as Record<string, unknown>)?.exportedRows as number | undefined;
    return l.type === 'data_export' && rows && rows > MASS_EXPORT_ROWS;
  });

  if (exportLogs.length > 0) {
    const users = Array.from(new Set(exportLogs.map((l) => l.userRef).filter(Boolean))) as string[];
    const ips = Array.from(new Set(exportLogs.map((l) => l.sourceIp)));
    patterns.push({
      type: 'MASS_DATA_EXPORT',
      description: `${exportLogs.length} exports de données massifs (> ${MASS_EXPORT_ROWS.toLocaleString()} lignes) détectés.`,
      affectedUsers: sanitizeList(users),
      affectedIps: ips,
      severity: 'high',
      confidence: 0.88,
      count: exportLogs.length,
    });
  }

  // ── 5. Pic d'appels API ───────────────────────
  const apiCalls = logs.filter((l) => l.type === 'api_call' || l.type === 'api_unauthorized');
  if (apiCalls.length > API_BURST_THRESHOLD) {
    patterns.push({
      type: 'API_BURST',
      description: `Pic d'activité API détecté : ${apiCalls.length} appels dans la période analysée.`,
      affectedUsers: [],
      affectedIps: [],
      severity: apiCalls.length > 50 ? 'high' : 'medium',
      confidence: 0.65,
      count: apiCalls.length,
    });
  }

  // ── 6. Pic d'erreurs 403/500 ──────────────────
  const erreursServeur = logs.filter((l) => {
    const code = (l.rawData as Record<string, unknown>)?.statusCode as number | undefined;
    return code === 403 || (code && code >= 500);
  });
  if (erreursServeur.length >= 5) {
    patterns.push({
      type: 'SERVER_ERROR_SPIKE',
      description: `${erreursServeur.length} erreurs 403/500 détectées, possible attaque ou dysfonctionnement.`,
      affectedUsers: [],
      affectedIps: Array.from(new Set(erreursServeur.map((l) => l.sourceIp))),
      severity: erreursServeur.length >= 15 ? 'critical' : 'high',
      confidence: 0.7,
      count: erreursServeur.length,
    });
  }

  // ── 7. Changement de privilèges ───────────────
  const changementsPrivileges = logs.filter((l) => l.type === 'role_change' || l.type === 'permission_grant');
  if (changementsPrivileges.length > 0) {
    const users = Array.from(new Set(changementsPrivileges.map((l) => l.userRef).filter(Boolean))) as string[];
    patterns.push({
      type: 'PRIVILEGE_CHANGE',
      description: `${changementsPrivileges.length} changement(s) de privilège détecté(s) — vérifier la légitimité.`,
      affectedUsers: sanitizeList(users),
      affectedIps: [],
      severity: 'critical',
      confidence: 0.9,
      count: changementsPrivileges.length,
    });
  }

  // ── Calcul du score global ────────────────────
  const rawScore = logs.reduce((acc, l) => acc + scoreSeverity(l.severity as Severity), 0);
  const patternBonus = patterns.reduce(
    (acc, p) => acc + scoreSeverity(p.severity) * p.confidence,
    0,
  );
  const globalRiskScore = clamp(Math.round((rawScore + patternBonus) / Math.max(logs.length, 1) * 8));

  const globalRiskLevel: Severity =
    globalRiskScore >= 75 ? 'critical'
      : globalRiskScore >= 50 ? 'high'
        : globalRiskScore >= 25 ? 'medium'
          : globalRiskScore >= 10 ? 'low'
            : 'info';

  // ── Recommandations ───────────────────────────
  const recommendations: string[] = [];

  if (patterns.some((p) => p.type === 'BRUTE_FORCE')) {
    recommendations.push('Activer le blocage automatique après 5 tentatives de connexion échouées.');
    recommendations.push('Mettre en place l\'authentification à deux facteurs (2FA) pour tous les comptes admin.');
  }
  if (patterns.some((p) => p.type === 'UNUSUAL_HOURS')) {
    recommendations.push('Configurer des alertes pour les connexions en dehors des heures de travail (8h–19h).');
  }
  if (patterns.some((p) => p.type === 'UNAUTHORIZED_ADMIN_ACCESS')) {
    recommendations.push('Auditer immédiatement les comptes concernés et vérifier les permissions.');
    recommendations.push('Mettre en place un système de surveillance des accès privilégiés (PAM).');
  }
  if (patterns.some((p) => p.type === 'MASS_DATA_EXPORT')) {
    recommendations.push('Limiter les exports de données à 1000 lignes max par requête sans validation admin.');
    recommendations.push('Chiffrer les exports et journaliser les destinataires.');
  }
  if (patterns.some((p) => p.type === 'SERVER_ERROR_SPIKE')) {
    recommendations.push('Investiguer immédiatement la cause des erreurs 403/500 (attaque en cours ou panne applicative).');
    recommendations.push('Vérifier les logs serveur détaillés et l\'état des dépendances (base de données, services externes).');
  }
  if (patterns.some((p) => p.type === 'PRIVILEGE_CHANGE')) {
    recommendations.push('Vérifier immédiatement que ce changement de privilège a été autorisé par un administrateur légitime.');
    recommendations.push('Auditer l\'historique complet des changements de rôle pour ce compte.');
  }
  if (recommendations.length === 0) {
    recommendations.push('Aucune anomalie critique détectée. Continuer la surveillance normale.');
  }

  const summary =
    patterns.length === 0
      ? `Analyse de ${logs.length} événements : aucune anomalie significative détectée. Score de risque global : ${globalRiskScore}/100.`
      : `Analyse de ${logs.length} événements : ${patterns.length} pattern(s) suspect(s) détecté(s). Score de risque global : ${globalRiskScore}/100. Attention immédiate requise pour : ${patterns
        .filter((p) => p.severity === 'critical' || p.severity === 'high')
        .map((p) => p.type)
        .join(', ') || 'aucun critique'}.`;

  return {
    analyzedCount: logs.length,
    globalRiskScore,
    globalRiskLevel,
    detectedPatterns: patterns,
    recommendations,
    summary,
    modelVersion: 'mock-v1.0.0',
    analyzedAt: new Date().toISOString(),
  };
}