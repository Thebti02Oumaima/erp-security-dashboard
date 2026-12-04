/**
 * Helpers pour appeler directement les route handlers Next.js en test.
 */
import { NextRequest } from 'next/server';

export const APP_ORIGIN = 'https://localhost';

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Corps brut (pour tester le JSON invalide) */
  rawBody?: string;
  headers?: Record<string, string>;
  /** false = pas d'en-tête Origin ; string = origine personnalisée */
  origin?: string | false;
  cookies?: Record<string, string>;
}

export function makeRequest(path: string, opts: RequestOptions = {}): NextRequest {
  const headers = new Headers(opts.headers ?? {});
  const method = opts.method ?? (opts.body !== undefined || opts.rawBody !== undefined ? 'POST' : 'GET');

  if (opts.origin !== false) headers.set('origin', opts.origin ?? APP_ORIGIN);
  if (opts.body !== undefined || opts.rawBody !== undefined) headers.set('content-type', 'application/json');
  if (opts.cookies) {
    headers.set('cookie', Object.entries(opts.cookies).map(([k, v]) => `${k}=${v}`).join('; '));
  }

  return new NextRequest(new URL(path, APP_ORIGIN), {
    method,
    headers,
    body: opts.rawBody ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
}

export async function readJson(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

/** Session NextAuth factice pour un rôle donné */
export function sessionFor(role: 'ADMIN' | 'ANALYSTE' | 'EMPLOYE', id = `user-${role.toLowerCase()}`) {
  return { user: { id, role, name: `Test ${role}`, email: `${role.toLowerCase()}@test.local` }, expires: '2999-01-01' };
}

/**
 * Espionne console.* et renvoie tout ce qui y a été écrit, pour vérifier
 * qu'aucun code OTP / secret n'apparaît jamais dans les logs.
 */
export function captureConsole() {
  const lines: string[] = [];
  const spies = (['log', 'info', 'warn', 'error'] as const).map((m) =>
    jest.spyOn(console, m).mockImplementation((...args: unknown[]) => {
      lines.push(args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    }),
  );
  return {
    output: () => lines.join('\n'),
    restore: () => spies.forEach((s) => s.mockRestore()),
  };
}
