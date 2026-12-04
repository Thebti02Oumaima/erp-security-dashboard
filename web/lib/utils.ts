/**
 * lib/utils.ts
 * Utilitaires partagés — formatage, classes CSS, couleurs de sévérité.
 */
import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import type { Severity, LogType, AlertStatus } from '@/types';

/** Fusionne les classes Tailwind sans conflit */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ── Formatage des dates ───────────────────────

export function formatDate(date: string | Date, fmt = 'dd/MM/yyyy HH:mm') {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return format(d, fmt, { locale: fr });
}

export function formatRelative(date: string | Date) {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return formatDistanceToNow(d, { addSuffix: true, locale: fr });
}

// ── Sévérité → couleurs Tailwind ─────────────

export const SEVERITY_CONFIG: Record<
  Severity,
  { label: string; bg: string; text: string; border: string; dot: string; badge: string }
> = {
  critical: {
    label:  'Critique',
    bg:     'bg-red-500/10',
    text:   'text-red-400',
    border: 'border-red-500/30',
    dot:    'bg-red-500',
    badge:  'bg-red-500/20 text-red-300 border border-red-500/30',
  },
  high: {
    label:  'Élevé',
    bg:     'bg-orange-500/10',
    text:   'text-orange-400',
    border: 'border-orange-500/30',
    dot:    'bg-orange-500',
    badge:  'bg-orange-500/20 text-orange-300 border border-orange-500/30',
  },
  medium: {
    label:  'Moyen',
    bg:     'bg-yellow-500/10',
    text:   'text-yellow-400',
    border: 'border-yellow-500/30',
    dot:    'bg-yellow-500',
    badge:  'bg-yellow-500/20 text-yellow-300 border border-yellow-500/30',
  },
  low: {
    label:  'Faible',
    bg:     'bg-green-500/10',
    text:   'text-green-400',
    border: 'border-green-500/30',
    dot:    'bg-green-500',
    badge:  'bg-green-500/20 text-green-300 border border-green-500/30',
  },
  info: {
    label:  'Info',
    bg:     'bg-blue-500/10',
    text:   'text-blue-400',
    border: 'border-blue-500/30',
    dot:    'bg-blue-500',
    badge:  'bg-blue-500/20 text-blue-300 border border-blue-500/30',
  },
};

// ── Type de log → libellé lisible ────────────

export const LOG_TYPE_LABELS: Record<LogType, string> = {
  login_attempt:     'Connexion',
  login_failed:      'Connexion échouée',
  api_call:          'Appel API',
  api_unauthorized:  'API non autorisé',
  server_error:      'Erreur serveur',
  unusual_activity:  'Activité inhabituelle',
  data_export:       'Export de données',
  permission_change: 'Changement de permission',
  role_change:       'Changement de rôle',
  permission_grant:  'Attribution de permission',
};

// ── Statut d'alerte → libellé + couleur ───────

export const ALERT_STATUS_CONFIG: Record<
  AlertStatus,
  { label: string; badge: string }
> = {
  nouvelle:  { label: 'Nouvelle',    badge: 'bg-red-500/20 text-red-300 border border-red-500/30' },
  en_cours:  { label: 'En cours',    badge: 'bg-orange-500/20 text-orange-300 border border-orange-500/30' },
  resolue:   { label: 'Résolue',     badge: 'bg-green-500/20 text-green-300 border border-green-500/30' },
  ignoree:   { label: 'Ignorée',     badge: 'bg-gray-500/20 text-gray-400 border border-gray-500/30' },
};

// ── Formatage des nombres ─────────────────────

export function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${(n / 1_000).toFixed(1)}k`;
  return n.toString();
}

/** Calcule la tendance en % entre deux valeurs */
export function computeTrend(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}

/** Tronque une chaîne */
export function truncate(str: string, maxLen = 50): string {
  return str.length > maxLen ? `${str.slice(0, maxLen)}…` : str;
}

/** Masque partiellement une IP pour l'affichage public */
export function maskIp(ip: string): string {
  const parts = ip.split('.');
  if (parts.length !== 4) return ip;
  return `${parts[0]}.${parts[1]}.***.***`;
}
