'use client';

/**
 * components/dashboard/RiskGauge.tsx
 * Jauge circulaire affichant le score de risque global (Design Clair).
 */
import { cn } from '@/lib/utils';

interface RiskGaugeProps {
  score: number; // 0–100
  loading?: boolean;
}

export function RiskGauge({ score, loading }: RiskGaugeProps) {
  const clampedScore = Math.max(0, Math.min(100, score));
  const radius  = 54;
  const stroke  = 8;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clampedScore / 100) * circumference;

  const level =
    clampedScore >= 75 ? { label: 'CRITIQUE',   color: '#dc2626', text: 'text-red-600'    } :
    clampedScore >= 50 ? { label: 'ÉLEVÉ',       color: '#ea580c', text: 'text-orange-600' } :
    clampedScore >= 25 ? { label: 'MODÉRÉ',      color: '#d97706', text: 'text-amber-600'  } :
                         { label: 'FAIBLE',       color: '#16a34a', text: 'text-emerald-600' };

  if (loading) {
    return (
      <div className="card p-5 flex items-center gap-6">
        <div className="skeleton w-32 h-32 rounded-full" />
        <div className="flex-1 space-y-2">
          <div className="skeleton h-5 w-24 rounded" />
          <div className="skeleton h-8 w-16 rounded" />
          <div className="skeleton h-4 w-40 rounded" />
        </div>
      </div>
    );
  }

  return (
    <div className="card p-5 bg-white border border-slate-200/80 shadow-xs">
      <div className="mb-3">
        <h3 className="text-sm font-bold text-slate-900">Score de risque global</h3>
        <p className="text-xs text-slate-500 font-medium mt-0.5">Basé sur les 24 dernières heures</p>
      </div>
      <div className="flex items-center gap-6">
        {/* SVG gauge */}
        <div className="relative flex-shrink-0">
          <svg width={128} height={128} viewBox="0 0 128 128" className="-rotate-90">
            {/* Background circle */}
            <circle cx={64} cy={64} r={radius} fill="none" stroke="#e2e8f0" strokeWidth={stroke} />
            {/* Progress */}
            <circle
              cx={64} cy={64} r={radius}
              fill="none"
              stroke={level.color}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 1s ease-in-out, stroke 0.5s ease' }}
            />
          </svg>
          {/* Center text */}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className={cn('text-2xl font-extrabold', level.text)}>{clampedScore}</span>
            <span className="text-[10px] text-slate-400 font-semibold">/ 100</span>
          </div>
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <span className={cn('text-sm font-extrabold tracking-wide', level.text)}>{level.label}</span>
          <p className="text-xs text-slate-600 font-medium mt-2 leading-relaxed">
            {clampedScore >= 75
              ? 'Intervention immédiate requise. Des activités critiques ont été détectées.'
              : clampedScore >= 50
              ? 'Surveillance renforcée recommandée. Plusieurs anomalies détectées.'
              : clampedScore >= 25
              ? 'Niveau de risque acceptable. Quelques points d\'attention.'
              : 'Aucune anomalie significative. Système opérationnel normal.'}
          </p>
          <div className="mt-3 w-full bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200/60">
            <div
              className="h-full rounded-full transition-all duration-1000"
              style={{ width: `${clampedScore}%`, background: level.color }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
