'use client';

/**
 * app/(dashboard)/layout.tsx
 * Layout partagé pour toutes les pages du dashboard (Design Clair).
 */
import { Sidebar } from '@/components/layout/Sidebar';
import { Navbar }  from '@/components/layout/Navbar';
import { usePathname } from 'next/navigation';

const PAGE_TITLES: Record<string, string> = {
  '/dashboard':    'Tableau de bord',
  '/logs':         'Journaux de sécurité',
  '/alerts':       'Alertes de sécurité',
  '/ai-analysis':  'Analyse IA',
  '/settings':     'Paramètres',
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const title    = PAGE_TITLES[pathname] ?? 'Sécu-ERP';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar />
      <Navbar title={title} />
      <main className="ml-64 pt-16 min-h-screen">
        <div className="p-6 animate-fade-in">
          {children}
        </div>
      </main>
    </div>
  );
}
