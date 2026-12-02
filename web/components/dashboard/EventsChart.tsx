'use client';

/**
 * components/dashboard/EventsChart.tsx
 * Graphique en aires — événements par heure sur 24h (Design Clair).
 */
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer,
} from 'recharts';
import type { TimeSeriesPoint } from '@/types';

interface EventsChartProps {
  data: TimeSeriesPoint[];
  loading?: boolean;
}

const CustomTooltip = ({ active, payload, label }: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string }>;
  label?: string;
}) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-lg text-xs">
      <p className="text-slate-900 font-bold mb-2">{label}</p>
      {payload.map((entry) => (
        <div key={entry.name} className="flex items-center gap-2 mb-1">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: entry.color }} />
          <span className="text-slate-600 font-medium">{entry.name} :</span>
          <span className="text-slate-900 font-bold">{entry.value}</span>
        </div>
      ))}
    </div>
  );
};

export function EventsChart({ data, loading }: EventsChartProps) {
  if (loading) {
    return (
      <div className="card p-5">
        <div className="skeleton h-5 w-48 rounded mb-4" />
        <div className="skeleton h-64 w-full rounded-lg" />
      </div>
    );
  }

  // Remplir les heures manquantes avec 0
  const filled: (TimeSeriesPoint & { display: string })[] = [];
  const now = new Date();
  for (let i = 23; i >= 0; i--) {
    const h    = new Date(now.getTime() - i * 3600000);
    const key  = `${h.getHours()}h`;
    const found = data.find((d) => d.hour === key);
    filled.push({
      hour:        key,
      date:        h.toISOString(),
      connections: found?.connections  ?? 0,
      failures:    found?.failures     ?? 0,
      apiErrors:   found?.apiErrors    ?? 0,
      serverErrors: found?.serverErrors ?? 0,
      display:     key,
    });
  }

  return (
    <div className="card p-5 bg-white border border-slate-200/80 shadow-xs">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Activité des 24 dernières heures</h3>
          <p className="text-xs text-slate-500 font-medium mt-0.5">Événements de sécurité par heure</p>
        </div>
      </div>
      <ResponsiveContainer width="100%" height={260}>
        <AreaChart data={filled} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
          <defs>
            <linearGradient id="colorConnections" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="#2563eb" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#2563eb" stopOpacity={0}   />
            </linearGradient>
            <linearGradient id="colorFailures" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="#dc2626" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#dc2626" stopOpacity={0}   />
            </linearGradient>
            <linearGradient id="colorApi" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="#d97706" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#d97706" stopOpacity={0}   />
            </linearGradient>
            <linearGradient id="colorServer" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="#7c3aed" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#7c3aed" stopOpacity={0}   />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis
            dataKey="display"
            tick={{ fill: '#64748b', fontSize: 11, fontWeight: 500 }}
            tickLine={false}
            axisLine={false}
            interval={2}
          />
          <YAxis
            tick={{ fill: '#64748b', fontSize: 11, fontWeight: 500 }}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
          />
          <Tooltip content={<CustomTooltip />} />
          <Legend
            wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }}
            formatter={(value) => <span style={{ color: '#475569', fontWeight: 600 }}>{value}</span>}
          />
          <Area type="monotone" dataKey="connections"  name="Connexions"      stroke="#2563eb" fill="url(#colorConnections)" strokeWidth={2} dot={false} />
          <Area type="monotone" dataKey="failures"     name="Échecs connexion" stroke="#dc2626" fill="url(#colorFailures)"    strokeWidth={2} dot={false} />
          <Area type="monotone" dataKey="apiErrors"    name="Erreurs API"     stroke="#d97706" fill="url(#colorApi)"         strokeWidth={2} dot={false} />
          <Area type="monotone" dataKey="serverErrors" name="Erreurs serveur" stroke="#7c3aed" fill="url(#colorServer)"      strokeWidth={2} dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
