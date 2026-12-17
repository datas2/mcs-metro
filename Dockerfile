# Stage 1: Build client (Vite) and server (TypeScript)
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.server.json vite.config.ts index.html ./
COPY shared ./shared
COPY public ./public
COPY src ./src
COPY server ./server

RUN npm run build

# Stage 2: Minimal production runtime for Cloud Run
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server

RUN mkdir -p /app/data/cache /app/data/saves && chown -R node:node /app

USER node

EXPOSE 8080

CMD ["node", "dist-server/server/index.js"]
