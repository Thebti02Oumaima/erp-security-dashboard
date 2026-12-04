'use client';

/**
 * components/layout/Sidebar.tsx
 * Navigation latérale (Design Clair)
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Shield, LayoutDashboard, FileText, Bell,
  Brain, Settings, ChevronRight, Activity,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  {
    group: 'Principal',
    items: [
      { href: '/dashboard',    label: 'Tableau de bord', icon: LayoutDashboard, badge: null },
      { href: '/alerts',       label: 'Alertes',         icon: Bell,            badge: 'alertes' },
      { href: '/logs',         label: 'Journaux',        icon: FileText,        badge: null },
    ],
  },
  {
    group: 'Intelligence',
    items: [
      { href: '/ai-analysis',  label: 'Analyse IA',     icon: Brain,           badge: null },
    ],
  },
  {
    group: 'Système',
    items: [
      { href: '/settings',     label: 'Paramètres',     icon: Settings,        badge: null },
    ],
  },
];

interface SidebarProps {
  activeAlerts?: number;
}

export function Sidebar({ activeAlerts = 0 }: SidebarProps) {
  const pathname = usePathname();

  return (
    <aside className="fixed inset-y-0 left-0 z-50 flex flex-col w-64 bg-white border-r border-slate-200/80 shadow-sm">
      {/* Logo */}
      <div className="flex items-center gap-3 px-5 h-16 border-b border-slate-100">
        <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-500/30">
          <Shield className="w-5 h-5" />
        </div>
        <div>
          <p className="text-sm font-bold text-slate-900 leading-tight">Sécu-ERP</p>
          <p className="text-[10px] text-slate-500 font-medium leading-tight">Security Dashboard</p>
        </div>
      </div>

      {/* Status indicator */}
      <div className="mx-3 mt-3 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200/60">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          <span className="text-xs text-emerald-700 font-semibold">Système opérationnel</span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 overflow-y-auto scrollbar-none space-y-6">
        {NAV_ITEMS.map((group) => (
          <div key={group.group}>
            <p className="px-3 mb-2 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              {group.group}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                const alertCount = item.badge === 'alertes' ? activeAlerts : 0;

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={cn(
                        'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150',
                        isActive
                          ? 'bg-blue-50 text-blue-600 font-semibold shadow-sm'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                      )}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <Icon className={cn('w-4 h-4 flex-shrink-0', isActive ? 'text-blue-600' : 'text-slate-400')} />
                      <span className="flex-1">{item.label}</span>
                      {alertCount > 0 && (
                        <span className="flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold bg-red-500 text-white">
                          {alertCount > 99 ? '99+' : alertCount}
                        </span>
                      )}
                      {isActive && <ChevronRight className="w-3.5 h-3.5 text-blue-500 opacity-80" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="px-3 py-4 border-t border-slate-100">
        <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/60">
          <div className="flex items-center gap-2 mb-1">
            <Activity className="w-3.5 h-3.5 text-blue-600" />
            <span className="text-[11px] text-slate-700 font-semibold">Générateur de logs</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-blue-600" />
            </span>
            <span className="text-[10px] text-slate-500 font-medium">Actif · toutes les 3s</span>
          </div>
        </div>
        <p className="text-center text-[10px] text-slate-400 font-medium mt-3">v1.0.0 · Environnement démo</p>
      </div>
    </aside>
  );
}
