FROM node:22.23.5-alpine3.24
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# Installation déterministe depuis le lockfile (pas de `npm install`)
RUN npm ci --omit=dev && npm cache clean --force
COPY generate.js ./
# Utilisateur non-root fourni par l'image node
USER node
CMD ["node", "generate.js"]
