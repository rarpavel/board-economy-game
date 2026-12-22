# Load test on the VPS (#127)

Since 22.12.2026 the game stays on the Hetzner VPS (`docs/ops/playtest.md`) instead of Fly and Neon, so the load test of spec #127 runs there. It answers three questions: how many concurrent matches the machine holds with the current container limits, what runs out first (the one Node core, memory, Postgres, Caddy), and whether a bigger plan would help.

## What runs where
- **On the VPS:** a throwaway stack `rollisle-load` (`deploy/loadtest/compose.yml`) in `/opt/rollisle-load`: the same server and web images as the running playtest version, Postgres with its own volume, the same memory and CPU limits. The game is reachable as plain HTTP on port 8081 under a path that is random per run; everything else on that port answers 404. Metrics are on `127.0.0.1:9091` and are read through an SSH tunnel.
- **On the admin machine** (a Mac with admin SSH and this repo): the load client of #76 (`packages/server/load/`, scenario `release`), so the generator does not take CPU from the server it measures.
- The playtest stack (`rollisle`), its database and cloudalert are not changed. Nothing of the test is written to the playtest database.

Rate limits (#70) key on the client IP, and one generator plays hundreds of guests. Only the load stack's `Caddyfile` sets the trusted client-IP header to loopback, which the server never limits; the playtest and production have no such header, and the server code has no bypass.

## Run
```bash
pnpm install
deploy/loadtest/run.sh <ssh host> <VPS address> --max 200      # steps 25, 50, 100, 200; 10 min each
deploy/loadtest/run.sh <ssh host> <VPS address> --max 200 --keep-going   # do not stop at the first failing step
deploy/loadtest/run.sh <ssh host> --down                       # remove what an interrupted run left
```
The script refuses to start when somebody is playing on the playtest, when cloudalert is not active, or when a port or the directory is taken. At the end, also after Ctrl-C or an error, it collects the logs, removes the stack with its volume and prints what is left (must be `0 containers, 0 volumes`). Results go to `packages/server/load/out/vps-<time>/`: `report.md` and `report.json` (per step, criteria of #76 decision 3 and #127 decision 4), `host.txt`, `monitor.tsv`, `containers.log`.

Do not run it while a deploy to the playtest is waiting or running: both would share the CPU and the numbers would be wrong. `monitor.tsv` records when the playtest's containers last started, so a deploy that slipped in shows up next to the step it spoiled.

## Watchdog
`monitor.sh` runs on the VPS as the transient unit `rollisle-load-watch` for the whole test. Every few seconds it logs load, free memory and disk, cloudalert's state, the playtest's open game connections and CPU and memory of every container. It stops the load stack when cloudalert is not active, when available memory falls under 10% of the machine (at least 300 MB), when the disk has under 1 GB free, or when somebody starts to play on the playtest. After `LOAD_MAX_SEC` (3 hours) it removes the stack by itself, so a lost admin session leaves nothing running.

## What the numbers do not include
- TLS: the load stack speaks plain HTTP (ports 80 and 443 belong to the playtest). Caddy's share of the work is otherwise the same.
- The rate-limit counters in Postgres: loopback requests skip them (a few small writes per player per match).
- The client-observed latency includes the generator's own network to the VPS; the pass rule of #76 assumes a generator in the same region. Read the server-side latency first.

## Results
Recorded in `docs/ops/release-capacity.md` after the measured run.
