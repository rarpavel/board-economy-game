# Production deploy (spec #72)

> Not in use: we stay on one VPS ([ADR 0009](../adr/0009-single-vps-hosting.md), [playtest.md](playtest.md)). This page and the Fly scripts are kept for the day one machine is not enough.

Every merge to `main` deploys the game server to Fly.io and the web client to Cloudflare Pages, without a person.
Until the accounts and secrets below exist (#71, #58), the same workflow runs as a dry run and prints every call.

## How a deploy works

1. `auto-merge.yml` merges a PR and starts `.github/workflows/deploy.yml` on `main` (merges made with
   `GITHUB_TOKEN` emit no `push` run). The workflow first checks that no CI check is red on that commit.
2. `scripts/deploy-server.sh`:
   1. `flyctl deploy --build-only --push --image-label <sha>`: the image `registry.fly.io/rollisle-server:<sha>`
      (same server image as the playtest, `deploy/playtest/Dockerfile` target `server`).
   2. `pnpm --filter @rollisle/server db:migrate` against Neon. Migrations must work with the release still running:
      add columns nullable or with defaults, drop only in a later release.
   3. Clones one running machine (same services and checks), cordons it, updates it to the new image with
      `SERVER_BUILD=<sha>`, waits for `/healthz`, uncordons it. New matches now land there. Each room sends its
      build to players in a `build` message right after `welcome`, and a 426 answer ends with `build=<sha>`, so a
      client can finish an old match on the bundle of that build (D164).
   4. Asks every old machine to drain (`fly ssh console … node /app/packages/server/src/deploy/drain-cli.ts`, which
      calls `POST /internal/drain` on localhost with `INTERNAL_TOKEN`).
3. A draining machine (`packages/server/src/deploy/`):
   - answers `/healthz` with 503 and sends new matches elsewhere (`fly-replay: elsewhere=true`);
   - keeps its live matches and waiting rooms; requests for them that reach another machine are replayed to it
     (`fly-replay: instance=<id>`), so a running match finishes where it started (D164);
   - exits 0 when its last match ends, or once every match left passed `start + 3 × limit + 60 min` (those go through
     the SIGTERM path of #64 and the new machine claims them). Restart policy `on-failure` keeps it stopped;
   - stopped machines of old images are destroyed by the cost job (#73).
4. `scripts/deploy-client.sh` builds the client and uploads it with `wrangler pages deploy` (project `rollisle-web`).
   The per-build copy `/b/<build>/` for clients finishing an old match comes with the client part of #72.

`DRY_RUN=1 scripts/deploy-server.sh` and `DRY_RUN=1 scripts/deploy-client.sh` print every call; PRs that change the
deploy run them in CI.

## Rollback

Run the **Deploy** workflow by hand (Actions → Deploy → Run workflow on `main`) with `image` =
`registry.fly.io/rollisle-server:<earlier sha>`. The script skips the build and drains as usual. A migration is
never rolled back: the previous release must already work with the new schema (rule above).

## Secrets (D92)

| Name | Where | Who holds it |
| --- | --- | --- |
| `FLY_API_TOKEN` (deploy token for this app only: `fly tokens create deploy`) | GitHub secret | Pasha |
| `DATABASE_URL` (Neon, direct connection, for migrations) | GitHub secret and Fly secret | Pasha |
| `CLOUDFLARE_API_TOKEN` (Pages edit, one project), `CLOUDFLARE_ACCOUNT_ID` | GitHub secrets | Pasha |
| `BETTER_AUTH_SECRET`, `INTERNAL_TOKEN`, `WEB_ORIGIN`, `SENTRY_DSN` | Fly secrets (`fly secrets set`) | Pasha |

Nothing is in the repository; `packages/server/.env.example` lists the names only.

## One-time setup (вручну, один раз)

1. `fly apps create rollisle-server` in the org of the hosting budget (#71); `fly secrets set` the values above.
2. Neon project in `aws-eu-central-1`; its connection string into both secret stores.
3. Cloudflare Pages project `rollisle-web`.
4. The first run of **Deploy** creates the machine from `fly.toml` (no machine is running yet).

## To verify in staging once (spec #72 acceptance)

- Start a match, deploy, see new matches land on the new machine and the old match finish on the old one, then the
  old machine stop. Record the log in the issue.
- `fly-replay: instance=<id>` to a machine whose `/healthz` is 503 while draining (if the proxy refuses it, fall back
  to the client setting `fly-force-instance-id`).
- `fly ssh console --command` sees the machine's secrets (`INTERNAL_TOKEN`) in its environment.
