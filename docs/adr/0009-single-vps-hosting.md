# 0009. Hosting on one VPS, with updates that do not stop matches

- Status: Accepted 22.12.2026 (Pasha: load-test this VPS, grow it if it is short; the VPS is production from now on). Sizing pending the load test (#76)
- Context: spec v9 §16 (D81, D91, D164), [0001](0001-stack.md) (Fly.io + Neon planned), [0006](0006-match-recovery-after-restart.md), #58, #72

## Question
The plan (0001, #72) was Fly.io machines + Neon, with a deploy that starts a new machine and lets the old one finish
its matches (`fly-replay`). Players already play on the playtest VPS (Docker compose, Caddy, Postgres in a container).
Do we move to Fly for the launch, and how does the VPS update without stopping matches?

## Decision
1. **Stay on the VPS.** One server process holds a few hundred matches (load test #76 measures the real number). When
   it is not enough, the VPS grows first (more CPU and memory, same setup). Fly.io comes back only when one machine,
   however big, is not enough or the VPS provider becomes the risk. The Fly code (fly.toml, scripts/deploy-server.sh,
   `fly-replay` routing, docs/ops/deploy.md) stays in the repository, unused, so that switch stays cheap.
2. **Two server slots.** compose.yml has `server-a` and `server-b`, the same image tag in normal operation only in one of
   them. `rollisle-deploy` starts the new version in the free slot and, once it is healthy, switches the client files,
   then asks the old slot to drain (`POST /internal/drain` from inside its container). The draining slot keeps its
   matches and waiting rooms until each ends (at most `start + 3 × limit + 60 min`, drain.ts) and exits 0; the next
   run of the timer removes it. With `restart: on-failure` an exited slot stays down; the timer starts the active slot
   again after a boot.
3. **Routing between slots.** Each slot knows its name (`INSTANCE_ID`) and its peers (`INSTANCE_PEERS`); `matches`
   records the owner, as on Fly. Caddy sends a request to the first slot whose `/healthz/accepting` answers 200, so new
   players reach the new version. A request for a match of the other slot: matchmaking is forwarded by the server to
   the owner over the Docker network and its answer goes back unchanged (Caddy cannot replay a request body); a
   WebSocket upgrade is answered `409` with `x-rollisle-route: <slot>` and Caddy's `handle_response` repeats the
   upgrade on that slot. Same decision table as Fly (`decideRoute`), different relay.
4. **Caddy is never restarted by an update.** The web image only carries the client and the Caddyfile; the long-running
   Caddy (pinned `caddy:2.11-alpine`) reads them from `/var/lib/rollisle/site`. An update unpacks the release next to
   the others, switches the `current` link and reloads Caddy if the Caddyfile changed; `stream_close_delay 4h` keeps open
   sockets through a reload. Each release keeps its copy at `/b/<sha>/` for 14 days, where a tab of an old match finishes
   it (#72 decision 5).
5. **Migrations stay compatible with the previous release**, which runs next to the new one: add columns nullable or
   with defaults, drop in a later release. The new slot applies them on boot.

## Consequences
- An ordinary deploy drops nobody and does not wait for an empty server. A third version cannot start while the
  previous one still drains: it waits (up to 6 h, then the oldest slot is stopped and its matches are claimed from
  Postgres by the running one, 0006).
- A change of compose.yml, the scripts or the units still needs `install.sh` and restarts everything once nobody plays.
- Both slots share the VPS during a drain: memory limits are per slot (1 GB), the load test sizes the VPS for two.
- The same pattern gives several game processes on one machine later (more slots, `lb_policy` other than `first`).
