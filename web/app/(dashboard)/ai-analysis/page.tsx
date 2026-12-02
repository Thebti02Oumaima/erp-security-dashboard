'use client';

/**
 * app/(dashboard)/ai-analysis/page.tsx
 * Page d'Analyse IA et détection avancée d'anomalies (Design Clair)
 */
import { useEffect, useState } from 'react';
import {
  Brain,
  Zap,
  AlertTriangle,
  Users,
  Terminal,
  Sparkles,
  RefreshCw,
  CheckCircle,
  FileCheck,
} from 'lucide-react';
import { formatDate, formatRelative, cn, SEVERITY_CONFIG } from '@/lib/utils';
import type { AIAnalysisResult } from '@/types';

/** Élément de l'historique des analyses (GET /api/ai/analyze) */
interface AnalyseEnregistree {
  id: string;
  summary: string;
  globalRiskScore: number;
  globalRiskLevel: string;
  createdAt: string;
}

export default function AiAnalysisPage() {
  const [analysisResult, setAnalysisResult] = useState<AIAnalysisResult | null>(null);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [pastAnalyses, setPastAnalyses] = useState<AnalyseEnregistree[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(true);

  const fetchHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await fetch('/api/ai/analyze');
      if (res.ok) {
        const json = await res.json();
        setPastAnalyses(json.data || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  const runAiAnalysis = async () => {
    setAnalyzing(true);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 100 }),
      });

      if (res.ok) {
        const data: AIAnalysisResult = await res.json();
        setAnalysisResult(data);
        fetchHistory();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <Brain className="w-5 h-5 text-purple-600" />
            Analyse et Scoring par IA
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Moteur d&apos;intelligence artificielle de détection des motifs d&apos;attaque et anomalies complexes.
          </p>
        </div>

        <button
          onClick={runAiAnalysis}
          disabled={analyzing}
          className="btn-primary inline-flex items-center gap-2 self-start sm:self-auto bg-purple-600 hover:bg-purple-700 text-white shadow-sm"
        >
          {analyzing ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              Analyse en cours...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 text-purple-200" />
              Lancer une analyse IA
            </>
          )}
        </button>
      </div>

      {/* Résultat d'analyse récent */}
      {analysisResult ? (
        <div className="space-y-6 animate-fade-in">
          {/* Card Récapitulatif Score de Risque */}
          <div className="card p-6 bg-gradient-to-br from-white to-purple-50/50 border border-purple-200 shadow-sm">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-purple-100 text-purple-700 border border-purple-200">
                    Modèle {analysisResult.modelVersion}
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    {analysisResult.analyzedCount} logs analysés
                  </span>
                </div>
                <h3 className="text-lg font-extrabold text-slate-900">Diagnostic Synthétique</h3>
                <p className="text-sm text-slate-700 font-medium leading-relaxed">
                  {analysisResult.summary}
                </p>
              </div>

              {/* Score visuel */}
              <div className="flex flex-col items-center justify-center p-4 bg-white rounded-xl border border-slate-200 min-w-[160px] shadow-sm">
                <span className="text-xs font-semibold text-slate-500 mb-1">Score de risque IA</span>
                <span className={cn(
                  'text-3xl font-extrabold',
                  analysisResult.globalRiskScore >= 70 ? 'text-red-600' :
                  analysisResult.globalRiskScore >= 40 ? 'text-orange-600' : 'text-emerald-600'
                )}>
                  {analysisResult.globalRiskScore} / 100
                </span>
                <span className="text-[10px] uppercase font-bold tracking-wider mt-1 text-slate-400">
                  {analysisResult.globalRiskLevel}
                </span>
              </div>
            </div>
          </div>

          {/* Motifs détectés */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-600" />
              Motifs d&apos;attaque et comportements anormaux détectés ({analysisResult.detectedPatterns.length})
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {analysisResult.detectedPatterns.map((pattern, idx) => {
                const sev = SEVERITY_CONFIG[pattern.severity as keyof typeof SEVERITY_CONFIG] || SEVERITY_CONFIG.info;

                return (
                  <div key={idx} className="card p-5 space-y-3 bg-white border border-slate-200/80 hover:border-slate-300 transition-all shadow-xs">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <AlertTriangle className={cn('w-4 h-4', sev.text)} />
                        {pattern.type.replace(/_/g, ' ')}
                      </h4>
                      <span className={cn('text-[10px] px-2 py-0.5 rounded-full font-bold border shadow-xs', sev.badge)}>
                        {sev.label}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 font-medium">{pattern.description}</p>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium pt-2 border-t border-slate-100">
                      <span>Confiance : <strong className="text-slate-900">{(pattern.confidence * 100).toFixed(0)}%</strong></span>
                      <span>Événements : <strong className="text-slate-900">{pattern.count}</strong></span>
                    </div>

                    {(pattern.affectedUsers.length > 0 || pattern.affectedIps.length > 0) && (
                      <div className="space-y-1 text-[11px]">
                        {pattern.affectedUsers.length > 0 && (
                          <p className="text-slate-500 font-medium truncate">
                            <Users className="w-3 h-3 inline mr-1 text-slate-400" />
                            Utilisateurs : <span className="text-slate-800">{pattern.affectedUsers.join(', ')}</span>
                          </p>
                        )}
                        {pattern.affectedIps.length > 0 && (
                          <p className="text-slate-500 font-medium truncate">
                            <Terminal className="w-3 h-3 inline mr-1 text-slate-400" />
                            IPs : <span className="text-slate-800">{pattern.affectedIps.join(', ')}</span>
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recommandations */}
          {analysisResult.recommendations.length > 0 && (
            <div className="card p-5 space-y-3 border-blue-200 bg-blue-50/50 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-blue-600" /> Recommandations de l&apos;IA
              </h3>
              <ul className="space-y-2">
                {analysisResult.recommendations.map((rec, i) => (
                  <li key={i} className="text-xs text-slate-800 font-medium flex items-start gap-2">
                    <CheckCircle className="w-3.5 h-3.5 text-blue-600 flex-shrink-0 mt-0.5" />
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="card p-12 text-center space-y-4 bg-white border border-slate-200/80 shadow-xs">
          <Brain className="w-16 h-16 text-purple-300 mx-auto" />
          <div className="max-w-md mx-auto space-y-1">
            <h3 className="text-base font-extrabold text-slate-900">Aucune analyse récente</h3>
            <p className="text-xs text-slate-500 font-medium">
              Cliquez sur le bouton ci-dessus pour exécuter le moteur IA d&apos;analyse de sécurité sur les derniers logs de l&apos;ERP.
            </p>
          </div>
        </div>
      )}

      {/* Historique des analyses */}
      <div className="card p-5 space-y-4 bg-white border border-slate-200/80 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900">Historique des analyses enregistrées</h3>
        {loadingHistory ? (
          <div className="skeleton h-12 w-full rounded" />
        ) : pastAnalyses.length === 0 ? (
          <p className="text-xs text-slate-500 font-medium">Aucune analyse enregistrée dans la base de données.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {pastAnalyses.map((item) => (
              <div key={item.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <p className="text-slate-900 font-bold">{item.summary}</p>
                  <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                    Score : <strong className="text-purple-600">{item.globalRiskScore}/100</strong> ({item.globalRiskLevel}) · {formatDate(item.createdAt)}
                  </p>
                </div>
                <span className="text-[11px] text-slate-400 font-medium">
                  {formatRelative(item.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
