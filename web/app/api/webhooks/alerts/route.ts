/**
 * app/api/webhooks/alerts/route.ts
 * Point d'entrée machine-à-machine pour n8n : reçoit un lot d'événements,
 * les persiste (table Log), lance l'analyse IA (ai-mock.ts), enregistre
 * le rapport (AIAnalysis) et crée les alertes (Alert) pour les patterns
 * high/critical. Authentifié par secret partagé, PAS par session NextAuth.
 * Payload validé strictement par Zod avant tout traitement (defense-in-depth
 * contre payload malformé ou malveillant venant de n8n).
 */
import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

import { analyze } from "@/lib/ai-provider";
import { logger } from "@/lib/logger";
import { safeSecretEquals } from "@/lib/secret-compare";
import type { Log as LogType, DetectedPattern } from "@/types";
import { Prisma } from "@prisma/client";

const evenementSchema = z.object({
    type: z.string().min(1).max(100),
    // Zod v4 : z.string().ip() supprimé → union ipv4/ipv6, ou fallback texte borné
    sourceIp: z.union([z.ipv4(), z.ipv6()]).or(z.string().min(1).max(45)),
    userRef: z.string().max(255).nullable().optional(),
    status: z.enum(["success", "failed", "unknown"]),
    severity: z.enum(["info", "low", "medium", "high", "critical"]),
    timestamp: z.string().datetime(),
    // Zod v4 : z.record() exige une clé ET une valeur
    rawData: z.record(z.string(), z.unknown()).optional(),
});

const payloadSchema = z.object({
    evenements: z.array(evenementSchema).min(1).max(500), // borne la taille du lot
});

export async function POST(request: Request) {
    const correlationId = request.headers.get("x-correlation-id") ?? crypto.randomUUID();

    // 1. Vérification du secret partagé (remplace la session NextAuth pour n8n)
    const secretRecu = request.headers.get("x-webhook-secret");
    if (!safeSecretEquals(secretRecu, process.env.N8N_WEBHOOK_SECRET)) {
        logger.warn("webhook_secret_invalid", { correlationId, route: "/api/webhooks/alerts" });
        return NextResponse.json({ error: "Secret invalide" }, { status: 401 });
    }

    // 2. Parsing JSON brut
    const bodyBrut = await request.json().catch(() => null);
    if (bodyBrut === null) {
        logger.warn("webhook_body_malformed", { correlationId });
        return NextResponse.json({ error: "Corps JSON invalide" }, { status: 400 });
    }

    // 3. Validation stricte du schéma — remplace l'ancien contrôle manuel
    const parsed = payloadSchema.safeParse(bodyBrut);
    if (!parsed.success) {
        logger.warn("webhook_payload_invalid", { correlationId, errors: parsed.error.flatten() });
        return NextResponse.json(
            { error: "Payload invalide", details: parsed.error.flatten() },
            { status: 400 }
        );
    }

    const { evenements } = parsed.data;

    logger.info("webhook_batch_received", {
        correlationId,
        nbEvenements: evenements.length,
        sourceIps: Array.from(new Set(evenements.map((e) => e.sourceIp))),
    });

    // 4. Persiste les logs bruts en base (table Log du schema.prisma)
    const logsCrees = await prisma.$transaction(
        evenements.map((ev) =>
            prisma.log.create({
                data: {
                    type: ev.type,
                    sourceIp: ev.sourceIp,
                    userRef: ev.userRef ?? null,
                    status: ev.status,
                    severity: ev.severity,
                    timestamp: new Date(ev.timestamp),
                    rawData: ev as unknown as Prisma.InputJsonValue,
                },
            })
        )
    );

    logger.info("webhook_logs_persisted", {
        correlationId,
        nbLogsCrees: logsCrees.length,
        logIds: logsCrees.map((l) => l.id),
    });

    // 5. Analyse IA sur le lot fraîchement inséré
    const analyse = await analyze(logsCrees as unknown as LogType[]);

    logger.info("webhook_ai_analysis_completed", {
        correlationId,
        globalRiskScore: analyse.globalRiskScore,
        globalRiskLevel: analyse.globalRiskLevel,
        nbPatternsDetectes: analyse.detectedPatterns.length,
        patternTypes: analyse.detectedPatterns.map((p) => p.type),
    });

    // 6. Sauvegarde le rapport d'analyse IA
    await prisma.aIAnalysis.create({
        data: {
            analyzedLogsIds: logsCrees.map((l) => l.id),
            logs: { connect: logsCrees.map((l) => ({ id: l.id })) },
            globalRiskScore: analyse.globalRiskScore,
            globalRiskLevel: analyse.globalRiskLevel,
            summary: analyse.summary,
            detectedPatterns: analyse.detectedPatterns as unknown as Prisma.InputJsonValue,
            recommendations: analyse.recommendations,
            modelVersion: analyse.modelVersion,
        },
    });

    // 7. Crée une Alert pour chaque pattern high/critical, rattachée à un log concerné
    const alertesCreees = [];
    for (const pattern of analyse.detectedPatterns as DetectedPattern[]) {
        if (pattern.severity !== "high" && pattern.severity !== "critical") continue;

        const logAssocie =
            logsCrees.find((l) => pattern.affectedIps?.includes(l.sourceIp)) ?? logsCrees[0];

        const alerte = await prisma.alert.create({
            data: {
                logId: logAssocie.id,
                severity: pattern.severity,
                title: pattern.type,
                description: pattern.description,
            },
        });

        logger.warn("alert_created", {
            correlationId,
            alertId: alerte.id,
            patternType: pattern.type,
            severity: pattern.severity,
            logId: logAssocie.id,
            affectedIps: pattern.affectedIps,
        });

        alertesCreees.push(alerte);
    }

    logger.info("webhook_batch_processed", {
        correlationId,
        nbEvenementsRecus: evenements.length,
        nbAlertesCreees: alertesCreees.length,
        globalRiskLevel: analyse.globalRiskLevel,
    });

    return NextResponse.json({
        nb_evenements_recus: evenements.length,
        globalRiskScore: analyse.globalRiskScore,
        globalRiskLevel: analyse.globalRiskLevel,
        alertes: alertesCreees,
    });
}
