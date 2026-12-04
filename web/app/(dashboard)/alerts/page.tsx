'use client';

/**
 * app/(dashboard)/alerts/page.tsx
 * Page de gestion et suivi des alertes de sécurité (Design Clair)
 */
import { useEffect, useState, useCallback } from 'react';
import {
  Bell,
  Filter,
  CheckCircle2,
  Clock,
  XCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';
import { formatRelative, formatDate, cn, SEVERITY_CONFIG, ALERT_STATUS_CONFIG } from '@/lib/utils';
import type { Alert, AlertStatus, PaginatedResponse } from '@/types';

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<string>('');

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', page.toString());
      params.set('pageSize', '10');
      if (statusFilter) params.set('status', statusFilter);
      if (severityFilter) params.set('severity', severityFilter);
      params.set('_t', Date.now().toString());

      const res = await fetch(`/api/alerts?${params.toString()}`);
      if (!res.ok) {
        if (res.status === 401) {
          window.location.href = '/login';
          return;
        }
        throw new Error('Erreur de chargement des alertes');
      }

      const json: PaginatedResponse<Alert> = await res.json();
      setAlerts(json.data || []);
      setTotal(json.total || 0);
      setTotalPages(json.totalPages || 1);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, severityFilter]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  const updateAlertStatus = async (alertId: string, newStatus: AlertStatus) => {
    setUpdatingId(alertId);
    try {
      const res = await fetch(`/api/alerts?id=${alertId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });

      if (res.ok) {
        setAlerts((prev) =>
          prev.map((a) => (a.id === alertId ? { ...a, status: newStatus } : a))
        );
      }
    } catch (err) {
      console.error(err);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <Bell className="w-5 h-5 text-red-600" />
            Alertes de Sécurité ({total})
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Gérez et traitez les événements critiques nécessitant une intervention.
          </p>
        </div>

        <button
          onClick={fetchAlerts}
          disabled={loading}
          className="btn-secondary text-xs self-start sm:self-auto"
        >
          <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
          Actualiser
        </button>
      </div>

      {/* Barre de filtres */}
      <div className="card p-4 flex flex-wrap items-center gap-4 bg-white border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="text-xs font-semibold text-slate-600">Filtres :</span>
        </div>

        {/* Statut */}
        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-900 font-medium focus:outline-none focus:border-blue-500"
        >
          <option value="">Tous les statuts</option>
          <option value="nouvelle">Nouvelle</option>
          <option value="en_cours">En cours</option>
          <option value="resolue">Résolue</option>
          <option value="ignoree">Ignorée</option>
        </select>

        {/* Sévérité */}
        <select
          value={severityFilter}
          onChange={(e) => { setSeverityFilter(e.target.value); setPage(1); }}
          className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-900 font-medium focus:outline-none focus:border-blue-500"
        >
          <option value="">Toutes les sévérités</option>
          <option value="critical">Critique</option>
          <option value="high">Élevée</option>
          <option value="medium">Moyenne</option>
          <option value="low">Faible</option>
          <option value="info">Info</option>
        </select>

        {(statusFilter || severityFilter) && (
          <button
            onClick={() => { setStatusFilter(''); setSeverityFilter(''); setPage(1); }}
            className="text-xs text-red-600 hover:text-red-700 font-semibold ml-auto"
          >
            Réinitialiser les filtres
          </button>
        )}
      </div>

      {/* Liste des alertes */}
      <div className="card bg-white border border-slate-200/80 divide-y divide-slate-100 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="skeleton h-16 w-full rounded-lg" />
            ))}
          </div>
        ) : alerts.length === 0 ? (
          <div className="text-center py-12">
            <ShieldAlert className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-bold text-slate-900">Aucune alerte trouvée</p>
            <p className="text-xs text-slate-500 font-medium mt-1">Aucune anomalie correspondant à vos critères.</p>
          </div>
        ) : (
          alerts.map((alert) => {
            const sev = SEVERITY_CONFIG[alert.severity as keyof typeof SEVERITY_CONFIG] || SEVERITY_CONFIG.info;
            const stat = ALERT_STATUS_CONFIG[alert.status as keyof typeof ALERT_STATUS_CONFIG] || ALERT_STATUS_CONFIG.nouvelle;
            const isUpdating = updatingId === alert.id;

            return (
              <div key={alert.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors">
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-slate-900">{alert.title}</span>
                    <span className={cn('text-[10px] px-2 py-0.5 rounded-full font-bold border shadow-xs', sev.badge)}>
                      {sev.label}
                    </span>
                    <span className={cn('text-[10px] px-2 py-0.5 rounded-full font-bold border shadow-xs', stat.badge)}>
                      {stat.label}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 font-medium">
                    {alert.description || 'Alerte générée automatiquement suite à la détection d\'une activité suspecte.'}
                  </p>

                  {alert.log && (
                    <div className="flex items-center gap-4 text-[11px] text-slate-500 font-medium flex-wrap">
                      <span>IP Source : <code className="text-slate-800 font-mono bg-slate-100 px-1 py-0.5 rounded border border-slate-200">{alert.log.sourceIp}</code></span>
                      {alert.log.userRef && (
                        <span>Utilisateur : <code className="text-slate-800 font-mono bg-slate-100 px-1 py-0.5 rounded border border-slate-200">{alert.log.userRef}</code></span>
                      )}
                      <span>Détecté : {formatDate(alert.createdAt)} ({formatRelative(alert.createdAt)})</span>
                    </div>
                  )}
                </div>

                {/* Actions de changement de statut */}
                <div className="flex items-center gap-2 flex-shrink-0 self-end md:self-auto">
                  {alert.status !== 'resolue' && (
                    <button
                      onClick={() => updateAlertStatus(alert.id, 'resolue')}
                      disabled={isUpdating}
                      className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition-colors inline-flex items-center gap-1 shadow-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Résoudre
                    </button>
                  )}
                  {alert.status === 'nouvelle' && (
                    <button
                      onClick={() => updateAlertStatus(alert.id, 'en_cours')}
                      disabled={isUpdating}
                      className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-xs font-bold transition-colors inline-flex items-center gap-1 shadow-xs"
                    >
                      <Clock className="w-3.5 h-3.5 text-amber-600" /> Prendre en charge
                    </button>
                  )}
                  {alert.status !== 'ignoree' && alert.status !== 'resolue' && (
                    <button
                      onClick={() => updateAlertStatus(alert.id, 'ignoree')}
                      disabled={isUpdating}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors inline-flex items-center gap-1 border border-slate-200 shadow-xs"
                    >
                      <XCircle className="w-3.5 h-3.5 text-slate-500" /> Ignorer
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-slate-500 font-medium">
            Page {page} sur {totalPages} ({total} alertes)
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1 || loading}
              className="btn-secondary text-xs disabled:opacity-50"
            >
              <ChevronLeft className="w-4 h-4" /> Précédent
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages || loading}
              className="btn-secondary text-xs disabled:opacity-50"
            >
              Suivant <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
