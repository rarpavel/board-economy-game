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
# Skin packs come from the same origin too (packages/client/src/skin/source.ts).
ENV VITE_SKINS_URL=/skins/
# The friends' playtest draws draft packs: the release packs (1.0.0) wait for the name check (D95, #123).
# A public deploy must not set this (#77 decision 3).
ENV VITE_SKINS_DRAFT=1
RUN pnpm --filter @rollisle/client build
# Release skin packs (#77): built here and signed with the key the deploy workflow passes as a build secret, so the
# site always has the packs its client asks for. The build fails if they do not verify with the release key
# (packages/skins/src/public-key.ts). Without the secret (CI, a local build) the image has no packs and the client
# draws the grey board. The key is mounted for this step only and stays out of the image layers.
RUN --mount=type=secret,id=skin_signing_key \
    if [ -s /run/secrets/skin_signing_key ]; then \
      SKIN_SIGNING_KEY="$(cat /run/secrets/skin_signing_key)" pnpm --filter @rollisle/skins build && \
      pnpm --filter @rollisle/skins verify && \
      mkdir packages/client/dist/skins && \
      for pack in packages/skins/dist/*/; do cp -r "$pack" packages/client/dist/skins/ || exit 1; done; \
    else \
      echo "No skin signing key: the image has no skin packs"; \
    fi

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
