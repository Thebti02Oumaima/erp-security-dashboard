'use client';

/**
 * app/(dashboard)/logs/page.tsx
 * Page d'exploration et de recherche dans les journaux de sécurité (Design Clair)
 */
import { useEffect, useState, useCallback } from 'react';
import {
  FileText,
  Search,
  Filter,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Code,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { formatDate, cn, SEVERITY_CONFIG, LOG_TYPE_LABELS } from '@/lib/utils';
import type { Log, PaginatedResponse } from '@/types';

export default function LogsPage() {
  const [logs, setLogs] = useState<Log[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', page.toString());
      params.set('pageSize', '15');
      if (search) params.set('search', search);
      if (typeFilter) params.set('type', typeFilter);
      if (severityFilter) params.set('severity', severityFilter);
      if (statusFilter) params.set('status', statusFilter);
      params.set('_t', Date.now().toString());

      const res = await fetch(`/api/logs?${params.toString()}`);
      if (!res.ok) {
        if (res.status === 401) {
          window.location.href = '/login';
          return;
        }
        throw new Error('Erreur lors du chargement des journaux.');
      }

      const json: PaginatedResponse<Log> = await res.json();
      setLogs(json.data || []);
      setTotal(json.total || 0);
      setTotalPages(json.totalPages || 1);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [page, search, typeFilter, severityFilter, statusFilter]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const toggleExpand = (id: string) => {
    setExpandedLogId((prev) => (prev === id ? null : id));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-600" />
            Journaux de Sécurité ({total})
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Consultez et recherchez parmi l&apos;ensemble des événements ERP enregistrés.
          </p>
        </div>

        <button
          onClick={fetchLogs}
          disabled={loading}
          className="btn-secondary text-xs self-start sm:self-auto"
        >
          <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
          Actualiser
        </button>
      </div>

      {/* Recherche et filtres */}
      <div className="card p-4 space-y-4 bg-white border border-slate-200/80 shadow-xs">
        {/* Recherche texte */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Rechercher par utilisateur, IP, type d'événement ou statut..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition-colors"
          />
        </div>

        {/* Filtres sélecteurs */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xs font-semibold text-slate-600">Filtres :</span>
          </div>

          <select
            value={typeFilter}
            onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
            className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-900 font-medium focus:outline-none focus:border-blue-500"
          >
            <option value="">Tous les types d&apos;événements</option>
            <option value="login_attempt">Connexion</option>
            <option value="login_failed">Connexion échouée</option>
            <option value="api_call">Appel API</option>
            <option value="api_unauthorized">API non autorisé</option>
            <option value="server_error">Erreur serveur</option>
            <option value="unusual_activity">Activité suspecte</option>
          </select>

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

          {(search || typeFilter || severityFilter || statusFilter) && (
            <button
              onClick={() => { setSearch(''); setTypeFilter(''); setSeverityFilter(''); setStatusFilter(''); setPage(1); }}
              className="text-xs text-red-600 hover:text-red-700 font-semibold ml-auto"
            >
              Effacer tout
            </button>
          )}
        </div>
      </div>

      {/* Tableau des logs */}
      <div className="card bg-white border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Horodatage</th>
                <th className="py-3 px-4">Type d&apos;événement</th>
                <th className="py-3 px-4">Utilisateur</th>
                <th className="py-3 px-4">IP Source</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-4">Sévérité</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                [...Array(6)].map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="p-4">
                      <div className="skeleton h-6 w-full rounded" />
                    </td>
                  </tr>
                ))
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-12">
                    <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-bold text-slate-900">Aucun journal trouvé</p>
                    <p className="text-xs text-slate-500 font-medium mt-1">Ajustez vos filtres de recherche.</p>
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const sev = SEVERITY_CONFIG[log.severity as keyof typeof SEVERITY_CONFIG] || SEVERITY_CONFIG.info;
                  const label = LOG_TYPE_LABELS[log.type] || log.type;
                  const isExpanded = expandedLogId === log.id;

                  return (
                    <tr key={log.id} className="hover:bg-slate-50/80 transition-colors group">
                      <td className="py-3 px-4 text-slate-900 font-mono font-semibold whitespace-nowrap">
                        {formatDate(log.timestamp, 'dd/MM/yyyy HH:mm:ss')}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {label}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 font-medium">
                        {log.userRef || <span className="text-slate-300">-</span>}
                      </td>
                      <td className="py-3 px-4 font-mono text-blue-600 font-semibold">
                        {log.sourceIp}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 font-mono text-[10px] font-semibold">
                          {log.status}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={cn('px-2 py-0.5 rounded-full font-bold text-[10px] border shadow-xs', sev.badge)}>
                          {sev.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => toggleExpand(log.id)}
                          className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 font-bold"
                        >
                          <Code className="w-3.5 h-3.5" />
                          {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Vue détaillée JSON dépliée */}
        {expandedLogId && (
          <div className="p-4 bg-slate-50 border-t border-slate-200">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-900 flex items-center gap-2">
                <Code className="w-4 h-4 text-purple-600" /> Détails JSON bruts (ID: {expandedLogId})
              </span>
              <button
                onClick={() => setExpandedLogId(null)}
                className="text-xs text-slate-500 hover:text-slate-800 font-semibold"
              >
                Fermer
              </button>
            </div>
            <pre className="p-3 bg-slate-900 border border-slate-800 rounded-lg text-xs font-mono text-emerald-400 overflow-x-auto shadow-inner">
              {JSON.stringify(
                logs.find((l) => l.id === expandedLogId),
                null,
                2
              )}
            </pre>
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-slate-500 font-medium">
            Page {page} sur {totalPages} ({total} résultats)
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
