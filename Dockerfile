# syntax=docker/dockerfile:1
# Image de production (ADR 010 §1) : serveur Next.js autonome, utilisateur non root, migrations versionnées embarquées.
# Construite par Coolify (docker-compose.with-db.yml) ou en local (docker-compose.local.yml). Aucun secret à la construction.

# --- 1. Dépendances ---
FROM node:22-alpine AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package.json package-lock.json ./
# HUSKY=0 : le script « prepare » (crochets git) n'a pas lieu d'être dans l'image.
RUN --mount=type=cache,target=/root/.npm \
    npm config set fetch-retries 5 && npm config set fetch-retry-mintimeout 20000 \
    && HUSKY=0 npm ci

# --- 2. Compilation Next.js (serveur autonome) ---
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# La compilation télécharge les polices next/font/google : accès à Internet requis (cas par défaut sur Coolify).
# Dossier public/ créé vide s'il n'existe pas, pour que la copie ci-dessous fonctionne avant et après son apparition.
RUN mkdir -p public && npm run build

# --- 3. Image d'exécution (sans outils de compilation ni drizzle-kit, utilisateur non root) ---
FROM node:22-alpine AS runner
WORKDIR /app
# PORT 3090 : le même numéro qu'en développement. APP_STARTUP_CHECKS=1 : contrôle des variables et administrateur
# initial au démarrage (src/instrumentation-node.ts), propre à l'image.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3090 \
    HOSTNAME=0.0.0.0 \
    APP_STARTUP_CHECKS=1
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
# Migrations SQL versionnées (+ meta/ ; rollbacks/ pour une restauration manuelle), appliquées si DB_MIGRATE_ON_START=1.
COPY --from=builder --chown=node:node /app/drizzle ./drizzle
USER node
EXPOSE 3090
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3090/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
