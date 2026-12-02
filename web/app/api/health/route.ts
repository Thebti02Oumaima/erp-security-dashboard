import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

// Sans cette directive, Next.js considère ce GET (sans paramètre `request`)
// comme statique : il l'exécute pendant `next build`, tente de joindre
// PostgreSQL (« Can't reach database server at localhost:5432 ») et fige une
// réponse 503 dans le build. La sonde doit refléter l'état À L'EXÉCUTION.
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: 'connected',
      version: '1.0.0',
    });
  } catch {
    return NextResponse.json(
      { status: 'error', database: 'disconnected', timestamp: new Date().toISOString() },
      { status: 503 },
    );
  }
}
