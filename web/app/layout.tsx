/**
 * app/layout.tsx — Root layout
 */
import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
  title: {
    default: 'Sécu-ERP | Tableau de bord de sécurité',
    template: '%s | Sécu-ERP',
  },
  description: 'Tableau de bord de supervision de la sécurité cloud pour application ERP — monitoring des connexions, alertes, analyse IA.',
  keywords: ['sécurité', 'ERP', 'cloud', 'monitoring', 'cybersécurité'],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
