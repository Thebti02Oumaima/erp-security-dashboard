'use client';

/**
 * components/dashboard/SeverityPieChart.tsx (Design Clair)
 */
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import type { SeverityDistribution } from '@/types';
import { SEVERITY_CONFIG } from '@/lib/utils';

const COLORS: Record<string, string> = {
  critical: '#dc2626',
  high:     '#ea580c',
  medium:   '#d97706',
  low:      '#16a34a',
  info:     '#2563eb',
};

interface SeverityPieChartProps {
  data: SeverityDistribution[];
  loading?: boolean;
}

const CustomLabel = ({ cx, cy, midAngle, innerRadius, outerRadius, percent }: {
  cx: number; cy: number; midAngle: number;
  innerRadius: number; outerRadius: number; percent: number;
}) => {
  if (percent < 0.05) return null;
  const RADIAN = Math.PI / 180;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  return (
    <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={700}>
      {`${(percent * 100).toFixed(0)}%`}
    </text>
  );
};

export function SeverityPieChart({ data, loading }: SeverityPieChartProps) {
  if (loading) {
    return (
      <div className="card p-5">
        <div className="skeleton h-5 w-40 rounded mb-4" />
        <div className="skeleton h-48 w-full rounded-lg" />
      </div>
    );
  }

  const chartData = data.map((d) => ({
    name:  SEVERITY_CONFIG[d.severity as keyof typeof SEVERITY_CONFIG]?.label ?? d.severity,
    value: d.count,
    pct:   d.percentage,
    key:   d.severity,
  }));

  return (
    <div className="card p-5 bg-white border border-slate-200/80 shadow-xs">
      <div className="mb-4">
        <h3 className="text-sm font-bold text-slate-900">Répartition par sévérité</h3>
        <p className="text-xs text-slate-500 font-medium mt-0.5">24 dernières heures</p>
      </div>

      <ResponsiveContainer width="100%" height={200}>
        <PieChart>
          <Pie
            data={chartData}
            cx="50%"
            cy="50%"
            innerRadius={55}
            outerRadius={85}
            paddingAngle={3}
            dataKey="value"
            labelLine={false}
            label={<CustomLabel cx={0} cy={0} midAngle={0} innerRadius={55} outerRadius={85} percent={0} />}
          >
            {chartData.map((entry) => (
              <Cell key={entry.key} fill={COLORS[entry.key] ?? '#64748b'} stroke="transparent" />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '12px', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)' }}
            formatter={(value: number, name: string) => [value, name]}
            labelStyle={{ color: '#0f172a', fontWeight: 600 }}
          />
        </PieChart>
      </ResponsiveContainer>

      {/* Legend */}
      <div className="space-y-2 mt-2">
        {chartData.map((d) => (
          <div key={d.key} className="flex items-center justify-between text-xs font-medium">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: COLORS[d.key] }} />
              <span className="text-slate-600">{d.name}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-slate-900 font-bold">{d.value}</span>
              <span className="text-slate-400">({d.pct}%)</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
