# syntax=docker/dockerfile:1
# Everything that is the same on every computer is built once, on the one that builds.
FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS build
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile && node scripts/build.ts /build

# The parts with compiled code are different for x86-64 and for ARM64.
FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/ packages/
RUN pnpm install --frozen-lockfile --prod --filter "@app/server..."

FROM node:24-bookworm-slim
COPY --from=dependencies /app /app
COPY --from=build /build /app/apps/server
WORKDIR /app/apps/server
RUN mkdir /data /library && chown node:node /data
USER node
# The first place that is offered when choosing a folder is the home of whoever runs the app.
ENV NODE_ENV=production \
  HOST=0.0.0.0 \
  PORT=4300 \
  HOME=/library \
  DATA_DIR=/data \
  WEB_DIR=/app/apps/server/web \
  MIGRATIONS_DIR=/app/apps/server/migrations \
  IMPORT_WORKER=/app/apps/server/import/worker.js \
  EXTENSION_WORKER=/app/apps/server/extensions/worker.js \
  OFFICIAL_EXTENSIONS=/app/apps/server/official
VOLUME ["/data", "/library"]
EXPOSE 4300
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4300/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# With --init, or `init: true`, closing it does not leave anything half done.
CMD ["node", "server/main.js"]
