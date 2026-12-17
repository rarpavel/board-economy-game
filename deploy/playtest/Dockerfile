# Two images for friend playtests (#58): `server` (Colyseus) and `web` (Caddy with the built client).
# Build from the repo root: docker build -f deploy/playtest/Dockerfile --target server .
FROM node:22-trixie-slim AS workspace
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
COPY . .

FROM workspace AS server-deps
RUN pnpm install --frozen-lockfile --prod --filter "@rollisle/server..."

FROM workspace AS client-build
RUN pnpm install --frozen-lockfile --filter "@rollisle/client..."
# Same origin as the page: Caddy forwards /game/* to the game server.
ENV VITE_SERVER_URL=/game
RUN pnpm --filter @rollisle/client build

# Node 22 runs the TypeScript sources directly (type stripping), so there is no server build step.
FROM node:22-trixie-slim AS server
ENV NODE_ENV=production PORT=2567
WORKDIR /app
COPY --from=server-deps /app ./
USER node
EXPOSE 2567
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=1s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:2567/').then(() => process.exit(0), () => process.exit(1))"]
CMD ["node", "packages/server/src/main.ts"]

FROM caddy:2.11-alpine AS web
COPY deploy/playtest/Caddyfile /etc/caddy/Caddyfile
COPY --from=client-build /app/packages/client/dist /srv
