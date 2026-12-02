'use client';

/**
 * app/(dashboard)/dashboard/page.tsx
 * Tableau de bord principal de supervision sécurité — Version Clair & Dynamique
 */
import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  Activity,
  Lock,
  Terminal,
  AlertTriangle,
  Bell,
  ShieldAlert,
  RefreshCw,
  ChevronRight,
  ShieldAlert as AlertIcon,
} from 'lucide-react';
import { MetricCard } from '@/components/dashboard/MetricCard';
import { RiskGauge } from '@/components/dashboard/RiskGauge';
import { SeverityPieChart } from '@/components/dashboard/SeverityPieChart';
import { EventsChart } from '@/components/dashboard/EventsChart';
import { formatRelative, cn, SEVERITY_CONFIG, ALERT_STATUS_CONFIG } from '@/lib/utils';
import type { DashboardStats, TimeSeriesPoint, SeverityDistribution, Alert } from '@/types';

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [timeSeries, setTimeSeries] = useState<TimeSeriesPoint[]>([]);
  const [severityDistribution, setSeverityDistribution] = useState<SeverityDistribution[]>([]);
  const [recentAlerts, setRecentAlerts] = useState<Alert[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [refreshInterval, setRefreshInterval] = useState<number>(3000); // 3s par défaut pour suivre le générateur
  const [secondsToNext, setSecondsToNext] = useState<number>(3);

  const fetchStats = useCallback(async (isSilent = false) => {
    if (!isSilent) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setError(null);
    try {
      const cacheBuster = `_t=${Date.now()}`;

      const [resStats, resAlerts] = await Promise.all([
        fetch(`/api/dashboard/stats?${cacheBuster}`),
        fetch(`/api/alerts?page=1&pageSize=5&${cacheBuster}`),
      ]);

      if (!resStats.ok || !resAlerts.ok) {
        if (resStats.status === 401 || resAlerts.status === 401) {
          window.location.href = '/login';
          return;
        }
        throw new Error('Impossible de récupérer les statistiques de sécurité.');
      }

      const [dataStats, dataAlerts] = await Promise.all([
        resStats.json(),
        resAlerts.json(),
      ]);

      setStats(dataStats.stats);
      setTimeSeries(dataStats.timeSeries);
      setSeverityDistribution(dataStats.severityDistribution);
      setRecentAlerts(dataAlerts.data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Une erreur de communication avec le serveur est survenue.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Premier chargement
  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  // Boucle d'auto-refresh basée sur un compte à rebours
  useEffect(() => {
    if (refreshInterval === 0) return;

    const timer = setInterval(() => {
      setSecondsToNext((prev) => {
        if (prev <= 1) {
          fetchStats(true); // Rafraîchissement silencieux
          return refreshInterval / 1000;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [refreshInterval, fetchStats]);

  // Réinitialiser le compte à rebours si l'intervalle change
  useEffect(() => {
    setSecondsToNext(refreshInterval / 1000);
  }, [refreshInterval]);

  const handleManualRefresh = () => {
    fetchStats(false);
    if (refreshInterval > 0) {
      setSecondsToNext(refreshInterval / 1000);
    }
  };

  if (error && !stats) {
    return (
      <div className="card p-6 border-red-200 bg-red-50 max-w-2xl mx-auto mt-12 text-center shadow-sm">
        <ShieldAlert className="w-12 h-12 text-red-600 mx-auto mb-4 animate-bounce" />
        <h2 className="text-lg font-bold text-slate-900 mb-2">Erreur de chargement</h2>
        <p className="text-sm text-red-600 mb-6 font-medium">{error}</p>
        <button
          onClick={handleManualRefresh}
          className="btn-primary inline-flex items-center gap-2"
        >
          <RefreshCw className="w-4 h-4" /> Réessayer
        </button>
      </div>
    );
  }

  // Métriques de fallback en cours de chargement initial
  const activeStats: DashboardStats = stats || {
    totalConnections: 0,
    failedLogins: 0,
    suspiciousApiCalls: 0,
    serverErrors: 0,
    activeAlerts: 0,
    unusualActivities: 0,
    riskScore: 0,
    trends: {
      totalConnections: 0,
      failedLogins: 0,
      suspiciousApiCalls: 0,
      serverErrors: 0,
      activeAlerts: 0,
    },
  };

  return (
    <div className="space-y-6">
      {/* Header avec indicateur Live dynamique */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2.5">
            Supervision de Sécurité ERP
            {refreshInterval > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="relative flex h-2 w-2">
                  <span className={cn(
                    "animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75",
                    refreshing && "duration-300 bg-blue-400"
                  )} />
                  <span className={cn(
                    "relative inline-flex rounded-full h-2 w-2 bg-emerald-500",
                    refreshing && "bg-blue-600"
                  )} />
                </span>
                Live {secondsToNext}s
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Supervision et détection des anomalies en temps réel.
          </p>
        </div>

        {/* Contrôles de rafraîchissement */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-white border border-slate-200 px-3 py-1.5 rounded-lg shadow-xs">
            <span className="text-xs font-medium text-slate-500">Actualisation :</span>
            <select
              value={refreshInterval}
              onChange={(e) => setRefreshInterval(Number(e.target.value))}
              className="bg-transparent text-slate-900 text-xs font-bold focus:outline-none cursor-pointer"
            >
              <option value={0}>Manuelle</option>
              <option value={3000}>Chaque 3s (Live)</option>
              <option value={5000}>Chaque 5s</option>
              <option value={10000}>Chaque 10s</option>
              <option value={30000}>Chaque 30s</option>
            </select>
          </div>

          <button
            onClick={handleManualRefresh}
            disabled={loading || refreshing}
            className="btn-secondary text-xs"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", (loading || refreshing) && "animate-spin")} />
            Rafraîchir
          </button>
        </div>
      </div>

      {/* Grid de Cartes Métriques */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <MetricCard
          id="total-connections"
          title="Connexions totales"
          value={activeStats.totalConnections}
          trend={activeStats.trends.totalConnections}
          icon={Activity}
          severity="info"
          loading={loading}
          description="Flux global d'authentification"
        />
        <MetricCard
          id="failed-logins"
          title="Connexions échouées"
          value={activeStats.failedLogins}
          trend={activeStats.trends.failedLogins}
          icon={Lock}
          severity={activeStats.failedLogins > 15 ? 'critical' : activeStats.failedLogins > 5 ? 'high' : 'default'}
          loading={loading}
          invertTrend={true}
          description="Tentatives erronées"
        />
        <MetricCard
          id="suspicious-api-calls"
          title="Appels API Bloqués"
          value={activeStats.suspiciousApiCalls}
          trend={activeStats.trends.suspiciousApiCalls}
          icon={Terminal}
          severity={activeStats.suspiciousApiCalls > 5 ? 'high' : activeStats.suspiciousApiCalls > 0 ? 'medium' : 'default'}
          loading={loading}
          invertTrend={true}
          description="Accès API non autorisés"
        />
        <MetricCard
          id="server-errors"
          title="Erreurs Serveur"
          value={activeStats.serverErrors}
          trend={activeStats.trends.serverErrors}
          icon={AlertTriangle}
          severity={activeStats.serverErrors > 3 ? 'high' : activeStats.serverErrors > 0 ? 'medium' : 'default'}
          loading={loading}
          invertTrend={true}
          description="Pannes ou requêtes 500"
        />
        <MetricCard
          id="active-alerts"
          title="Alertes Actives"
          value={activeStats.activeAlerts}
          trend={activeStats.trends.activeAlerts}
          icon={Bell}
          severity={activeStats.activeAlerts > 0 ? 'critical' : 'default'}
          loading={loading}
          invertTrend={true}
          description="Alertes en cours de traitement"
        />
        <MetricCard
          id="unusual-activities"
          title="Activités Suspectes"
          value={activeStats.unusualActivities}
          icon={ShieldAlert}
          severity={activeStats.unusualActivities > 0 ? 'high' : 'default'}
          loading={loading}
          description="Anomalies IA détectées"
        />
      </div>

      {/* Graphiques et Liste des alertes récentes */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* Colonne Principale (Graphique d'activité + Alertes Récentes) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Graphique de l'activité */}
          <EventsChart data={timeSeries} loading={loading} />

          {/* Flux d'alertes récentes */}
          <div className="card p-5 bg-white border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Dernières alertes de sécurité</h3>
                <p className="text-xs text-slate-500 font-medium mt-0.5">Dernières anomalies détectées sur l&apos;ERP</p>
              </div>
              <Link
                href="/alerts"
                className="text-xs text-blue-600 hover:text-blue-700 font-bold inline-flex items-center gap-0.5 transition-colors"
              >
                Tout voir <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {loading ? (
              <div className="space-y-3">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="skeleton h-14 w-full rounded-lg" />
                ))}
              </div>
            ) : recentAlerts.length === 0 ? (
              <div className="text-center py-8 border border-dashed border-slate-200 rounded-lg">
                <AlertIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-500 font-medium">Aucune alerte active dans le système.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentAlerts.map((alert) => {
                  const sev = SEVERITY_CONFIG[alert.severity as keyof typeof SEVERITY_CONFIG] || SEVERITY_CONFIG.info;
                  const stat = ALERT_STATUS_CONFIG[alert.status as keyof typeof ALERT_STATUS_CONFIG] || ALERT_STATUS_CONFIG.nouvelle;

                  return (
                    <div key={alert.id} className="py-3 flex items-center justify-between gap-4 first:pt-0 last:pb-0 hover:bg-slate-50/80 transition-colors px-2 rounded-lg">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-900">{alert.title}</span>
                          <span className={cn("text-[10px] px-2 py-0.5 rounded-full font-bold border shadow-xs", sev.badge)}>
                            {sev.label}
                          </span>
                          <span className={cn("text-[10px] px-2 py-0.5 rounded-full font-bold border shadow-xs", stat.badge)}>
                            {stat.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 font-medium mt-1 truncate">
                          {alert.description || 'Pas de description supplémentaire.'}
                        </p>
                        {alert.log && (
                          <div className="flex items-center gap-3 text-[11px] text-slate-500 font-medium mt-1">
                            <span>IP: <code className="text-slate-800 font-mono bg-slate-100 px-1 py-0.5 rounded border border-slate-200">{alert.log.sourceIp}</code></span>
                            {alert.log.userRef && (
                              <span>Utilisateur: <code className="text-slate-800 font-mono bg-slate-100 px-1 py-0.5 rounded border border-slate-200">{alert.log.userRef}</code></span>
                            )}
                          </div>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400 font-medium whitespace-nowrap">
                        {formatRelative(alert.createdAt)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Colonne Latérale (Jauge de risque global + Diagramme par sévérité) */}
        <div className="space-y-6 col-span-1">
          <RiskGauge score={activeStats.riskScore} loading={loading} />
          <SeverityPieChart data={severityDistribution} loading={loading} />
        </div>

      </div>
    </div>
  );
}
