'use client';

/**
 * components/dashboard/MetricCard.tsx
 * Carte de métrique avec tendance et icône (Design Clair).
 */
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { cn, formatNumber } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';

interface MetricCardProps {
  id: string;
  title: string;
  value: number;
  trend?: number;      // % de variation
  icon: LucideIcon;
  severity?: 'critical' | 'high' | 'medium' | 'low' | 'info' | 'default';
  description?: string;
  loading?: boolean;
  invertTrend?: boolean; // true = baisse = bon signe (ex: erreurs)
}

const SEVERITY_STYLES = {
  critical: { card: 'border-red-200 bg-white hover:border-red-300',    icon: 'bg-red-50 text-red-600',    glow: 'shadow-red-500/5'    },
  high:     { card: 'border-orange-200 bg-white hover:border-orange-300', icon: 'bg-orange-50 text-orange-600', glow: 'shadow-orange-500/5' },
  medium:   { card: 'border-amber-200 bg-white hover:border-amber-300', icon: 'bg-amber-50 text-amber-600', glow: 'shadow-amber-500/5' },
  low:      { card: 'border-emerald-200 bg-white hover:border-emerald-300',  icon: 'bg-emerald-50 text-emerald-600',  glow: 'shadow-emerald-500/5'  },
  info:     { card: 'border-blue-200 bg-white hover:border-blue-300',   icon: 'bg-blue-50 text-blue-600',    glow: 'shadow-blue-500/5'   },
  default:  { card: 'border-slate-200 bg-white hover:border-slate-300',     icon: 'bg-slate-100 text-slate-600',     glow: ''                     },
};

export function MetricCard({
  id, title, value, trend, icon: Icon, severity = 'default',
  description, loading = false, invertTrend = false,
}: MetricCardProps) {
  const styles = SEVERITY_STYLES[severity];

  const trendPositive = invertTrend
    ? (trend ?? 0) < 0   // Pour les erreurs : baisse = bon
    : (trend ?? 0) > 0;  // Pour les connexions : hausse = bon

  const TrendIcon = (trend ?? 0) === 0 ? Minus : (trend ?? 0) > 0 ? TrendingUp : TrendingDown;
  const trendColor = (trend ?? 0) === 0
    ? 'text-slate-400'
    : trendPositive ? 'text-emerald-600' : 'text-red-600';

  if (loading) {
    return (
      <div className="stat-card">
        <div className="skeleton w-10 h-10 rounded-xl" />
        <div className="skeleton h-8 w-24 rounded" />
        <div className="skeleton h-4 w-32 rounded" />
      </div>
    );
  }

  return (
    <div
      id={id}
      className={cn(
        'stat-card group relative overflow-hidden bg-white border rounded-xl shadow-xs transition-all duration-200 hover:shadow-md',
        styles.card,
      )}
    >
      {/* Background decoration */}
      <div className="absolute -top-4 -right-4 w-24 h-24 rounded-full opacity-10 bg-current blur-2xl pointer-events-none" />

      {/* Icon + trend */}
      <div className="flex items-start justify-between">
        <div className={cn('p-2.5 rounded-xl font-bold shadow-xs', styles.icon)}>
          <Icon className="w-5 h-5" />
        </div>
        {trend !== undefined && (
          <div className={cn('flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full bg-slate-50 border border-slate-100', trendColor)}>
            <TrendIcon className="w-3 h-3" />
            {Math.abs(trend)}%
          </div>
        )}
      </div>

      {/* Value */}
      <div>
        <p className="text-3xl font-extrabold text-slate-900 tracking-tight">
          {formatNumber(value)}
        </p>
        <p className="text-xs font-semibold text-slate-600 mt-0.5">{title}</p>
      </div>

      {/* Description */}
      {description && (
        <p className="text-[11px] text-slate-500 font-medium leading-snug">{description}</p>
      )}
    </div>
  );
}
