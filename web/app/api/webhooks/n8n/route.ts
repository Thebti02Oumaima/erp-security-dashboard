/**
 * app/api/webhooks/n8n/route.ts
 * Reçoit les événements depuis n8n et crée des alertes en base.
 */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { N8nWebhookSchema } from '@/lib/validators';
import { safeSecretEquals } from '@/lib/secret-compare';

export async function POST(req: NextRequest) {
  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: 'Corps JSON invalide' }, { status: 400 }); }

  // Vérification du secret partagé AVANT toute validation détaillée : un
  // appelant non authentifié ne doit pas obtenir la structure attendue du
  // payload. Comparaison en temps constant.
  const secretRecu = (body as { secret?: unknown } | null)?.secret;
  if (!safeSecretEquals(typeof secretRecu === 'string' ? secretRecu : null, process.env.N8N_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: 'Secret invalide' }, { status: 403 });
  }

  const parsed = N8nWebhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Payload invalide', details: parsed.error.flatten() }, { status: 422 });
  }

  const { event, data } = parsed.data;

  if (event === 'alert') {
    // Créer ou retrouver un log de référence
    let logId = data.logId;

    if (!logId) {
      // Créer un log synthétique pour référence
      const log = await prisma.log.create({
        data: {
          type:      'unusual_activity',
          sourceIp:  '0.0.0.0',
          status:    'warning',
          severity:  data.severity ?? 'high',
          timestamp: data.timestamp ? new Date(data.timestamp) : new Date(),
          rawData:   { source: 'n8n', title: data.title },
        },
      });
      logId = log.id;
    }

    const alert = await prisma.alert.create({
      data: {
        logId,
        severity:    data.severity ?? 'high',
        status:      'nouvelle',
        title:       data.title ?? 'Alerte n8n',
        description: data.description,
      },
    });

    return NextResponse.json({ success: true, alertId: alert.id });
  }

  return NextResponse.json({ success: true, event });
}
