# syntax=docker/dockerfile:1
# ─────────────────────────────────────────────────────────────────────────────
# Image de production — ERP Security Dashboard (Next.js)
#
#  • Multi-stage : le runtime ne contient ni compilateur, ni sources, ni deps dev
#  • npm ci (install déterministe à partir du lockfile, pas de npm install)
#  • Exécution sous un utilisateur non-root (UID 1001)
#  • Les secrets ne sont JAMAIS passés en ARG/ENV du stage runner :
#    ils arrivent à l'exécution via Docker Compose / ECS Task Definition /
#    AWS Secrets Manager
# ─────────────────────────────────────────────────────────────────────────────

# ── Étape 1 : builder (deps + client Prisma + build Next.js) ────────────────
FROM node:22.23.5-alpine3.24 AS builder
WORKDIR /app

# openssl : nécessaire à Prisma / bcrypt, libc6-compat : compatibilité musl
RUN apk add --no-cache openssl libc6-compat

# Dépendances en premier (cache Docker : recompilé seulement si le lock change)
COPY package.json package-lock.json* ./
RUN npm ci --legacy-peer-deps

# Source + génération du client Prisma + build de production
COPY . .

# Aucune variable d'environnement applicative n'est nécessaire au build :
#  - les routes qui touchent la base sont dynamiques (export const dynamic),
#    `next build` ne se connecte donc jamais à PostgreSQL ;
#  - NEXTAUTH_URL n'est PAS figé dans le bundle (voir next.config.js) : la
#    valeur réelle est lue à l'exécution (Compose / ECS Task Definition).
ENV NEXT_TELEMETRY_DISABLED=1

RUN npx prisma generate
RUN npm run build

# ── Étape 2 : migrator (one-shot : prisma migrate deploy / seed) ────────────
# Réutilise le builder (CLI Prisma + tsx + sources prisma/). Utilisé par le
# service `migrate` de docker-compose.yml ; jamais déployé comme serveur web.
FROM builder AS migrator
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

# ── Étape 3 : runner (minimal, non-root, deps de production seulement) ──────
FROM node:22.23.5-alpine3.24 AS runner
WORKDIR /app

RUN apk add --no-cache openssl libc6-compat

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000

# Utilisateur non-root : aucune exécution en root dans le conteneur
RUN addgroup -S -g 1001 app && adduser -S -u 1001 -G app app

# Dépendances de PRODUCTION uniquement (prisma est en dependencies :
# nécessaire à `prisma migrate deploy` au démarrage / via ECS Exec).
# Le schéma est copié AVANT l'installation pour que @prisma/client
# génère le client query engine au bon moment.
COPY package.json package-lock.json* ./
COPY prisma ./prisma
RUN npm ci --legacy-peer-deps --omit=dev && npm cache clean --force

# Artefacts de build uniquement — aucun source, aucun .env, aucun certificat
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/next.config.js ./next.config.js

# L'utilisateur app doit pouvoir écrire dans le répertoire de travail
# (cache Next.js, fichiers de trace) — propriété appliquée après copie
RUN chown -R app:app /app
USER app

EXPOSE 3000

# Vérification locale du conteneur (l'orchestrateur ECS utilise le health
# check de l'ALB, ce HEALTHCHECK sert à Docker Compose / docker run)
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

# next start directement (PID 1) : SIGTERM transmis correctement à l'arrêt
CMD ["node_modules/.bin/next", "start"]
