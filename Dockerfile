FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json tsconfig.json ./
COPY packages/core/package.json packages/core/
COPY packages/i18n/package.json packages/i18n/
COPY server/package.json server/
COPY web/package.json web/

RUN npm ci

COPY packages/ packages/
COPY server/ server/
COPY web/ web/

RUN npm run build
RUN npm prune --omit=dev

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
ENV HOST=0.0.0.0
ENV DATA_DIR=/app/data
ENV BACKUPS_DIR=/app/backups

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/core/package.json ./packages/core/
COPY --from=builder /app/packages/core/dist ./packages/core/dist
COPY --from=builder /app/packages/i18n/package.json ./packages/i18n/
COPY --from=builder /app/packages/i18n/dist ./packages/i18n/dist
COPY --from=builder /app/server/package.json ./server/
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/web/dist ./web/dist

VOLUME ["/app/data", "/app/backups"]
EXPOSE 8080

CMD ["node", "server/dist/main.js"]
