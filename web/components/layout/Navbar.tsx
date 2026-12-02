'use client';

/**
 * components/layout/Navbar.tsx
 * Barre de navigation supérieure (Design Clair)
 */
import { useSession, signOut } from 'next-auth/react';
import { Bell, LogOut, User, RefreshCw, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import type { SessionUser, UserRole } from '@/types';
import Link from 'next/link';

interface NavbarProps {
  title?: string;
  onRefresh?: () => void;
  loading?: boolean;
}

export function Navbar({ title = 'Tableau de bord', onRefresh, loading }: NavbarProps) {
  const { data: session } = useSession();
  const user = session?.user as SessionUser | undefined;
  const [menuOpen, setMenuOpen] = useState(false);

  const roleConfig: Record<UserRole, { label: string; color: string }> = {
    ADMIN: { label: 'Admin', color: 'text-purple-700 bg-purple-50 border-purple-200' },
    ANALYSTE: { label: 'Analyste', color: 'text-blue-700 bg-blue-50 border-blue-200' },
    EMPLOYE: { label: 'Employé', color: 'text-slate-600 bg-slate-50 border-slate-200' },
  };
  const role = (user?.role && roleConfig[user.role]) || roleConfig.EMPLOYE;

  return (
    <header className="fixed top-0 right-0 left-64 z-40 h-16 flex items-center px-6 gap-4
                       bg-white/80 backdrop-blur-xl border-b border-slate-200/80 shadow-xs">
      {/* Page title */}
      <div className="flex-1">
        <h1 className="text-base font-bold text-slate-900">{title}</h1>
        <p className="text-xs text-slate-500 font-medium">
          {new Date().toLocaleDateString('fr-FR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </p>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2">
        {/* Refresh */}
        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={loading}
            className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors"
            title="Actualiser"
            aria-label="Actualiser les données"
          >
            <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
          </button>
        )}

        {/* Notifications */}
        <button className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors relative" aria-label="Notifications">
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full animate-pulse" />
        </button>

        {/* User menu */}
        <div className="relative">
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors border border-transparent hover:border-slate-200"
            aria-expanded={menuOpen}
            aria-label="Menu utilisateur"
          >
            {/* Avatar */}
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600
                            flex items-center justify-center text-white text-xs font-bold shadow-sm">
              {user?.name?.[0]?.toUpperCase() ?? 'U'}
            </div>
            <div className="text-left hidden sm:block">
              <p className="text-xs font-bold text-slate-900 leading-tight">{user?.name ?? 'Utilisateur'}</p>
              <span className={cn('text-[10px] font-bold px-1.5 py-0.2 rounded border', role.color)}>
                {role.label}
              </span>
            </div>
            <ChevronDown className={cn('w-3.5 h-3.5 text-slate-400 transition-transform', menuOpen && 'rotate-180')} />
          </button>

          {/* Dropdown */}
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 top-full mt-2 z-50 w-56 bg-white border border-slate-200 rounded-xl py-1 animate-in fade-in slide-in-from-top-2 duration-150 shadow-xl">
                <div className="px-4 py-3 border-b border-slate-100">
                  <p className="text-sm font-bold text-slate-900 truncate">{user?.name}</p>
                  <p className="text-xs text-slate-500 truncate">{user?.email}</p>
                </div>
                <div className="py-1">
                  <Link
                    href="/profile"
                    onClick={() => setMenuOpen(false)}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium
               text-slate-700 hover:text-slate-900 hover:bg-slate-50 transition-colors"
                  >
                    <User className="w-4 h-4 text-slate-400" />
                    Mon profil
                  </Link>
                  <button
                    onClick={() => signOut({ callbackUrl: '/login' })}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium
               text-red-600 hover:text-red-700 hover:bg-red-50 transition-colors"
                    id="logout-btn"
                  >
                    <LogOut className="w-4 h-4" />
                    Déconnexion
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
