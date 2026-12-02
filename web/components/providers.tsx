'use client';

/**
 * components/providers.tsx
 * SessionProvider + react-hot-toast.
 */
import { SessionProvider } from 'next-auth/react';
import { Toaster } from 'react-hot-toast';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      {children}
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: '#1c2128',
            color:      '#e6edf3',
            border:     '1px solid #30363d',
            borderRadius: '10px',
            fontSize:   '14px',
          },
          success: { iconTheme: { primary: '#3fb950', secondary: '#0d1117' } },
          error:   { iconTheme: { primary: '#f85149', secondary: '#0d1117' } },
        }}
      />
    </SessionProvider>
  );
}
