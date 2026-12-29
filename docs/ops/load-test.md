# Load test on the VPS (#127)

Since 22.12.2026 the game stays on the Hetzner VPS (`docs/ops/playtest.md`) instead of Fly and Neon, so the load test of spec #127 runs there. It answers three questions: how many concurrent matches the machine holds with the current container limits, what runs out first (the one Node core, memory, Postgres, Caddy), and whether a bigger plan would help.

## What runs where
- **On the VPS:** a throwaway stack `rollisle-load` (`deploy/loadtest/compose.yml`) in `/opt/rollisle-load`, started and removed by `deploy/loadtest/rollisle-loadtest`: the server image of the running release in the same two slots (`server-a`, `server-b`) with the same limits, Postgres with its own volume, and the live stack's Caddy with the live site's routing between the slots (the load stack's `Caddyfile` imports a copy of `/var/lib/rollisle/site/Caddyfile`). The game is reachable as plain HTTP on port 8081 under a path that is random per run; everything else on that port answers 404. The slots' metrics are under the same path (`/metrics/server-a`, `/metrics/server-b`).
- **The generator** is somewhere else, so it does not take CPU from the server it measures: a GitHub runner (the `Load test` workflow) or an admin machine (a Mac with admin SSH and this repo). It runs the load client of #76 (`packages/server/load/`, scenario `release`).
- The live stack (`rollisle`), its database and cloudalert are not changed. Nothing of the test is written to the live database.

Rate limits (#70) key on the client IP, and one generator plays hundreds of guests. Only the load stack's `Caddyfile` sets the client-IP header its servers trust (`X-Real-IP`) to loopback, which the server never limits; the live stack reads another header, and the server code has no bypass.

## Run
From GitHub, without an admin machine: the workflow **Load test** («Run workflow», or the label `run-load-test` on an issue: the report comes back as a comment there, and the label is taken off). One test runs at a time. An update of the live site does not run under a test: `rollisle-deploy` defers it while the test's containers are up (the timer applies it within 2 minutes after they go), and a test does not start while an update is waiting. The label `run-load-test-trial` (plan `trial`) runs the 25-match step alone, about 10 minutes: use it after `install.sh` to see the stack start on the VPS before a night goes to the release run. The plan `down` of «Run workflow» removes what a broken run left. The runner reaches the VPS with the deploy key, which may call only `loadtest up|roll|restart|collect|down` (`deploy/playtest/rollisle-deploy-ssh`); `deploy/playtest/install.sh` installs that side, so run it once after a change of `deploy/loadtest/`.

From an admin machine:
```bash
pnpm install
deploy/loadtest/run.sh <ssh host> <VPS address> release                    # the whole release run, about 3 h 40 min
deploy/loadtest/run.sh <ssh host> <VPS address> steps --max 200 --keep-going  # capacity steps only, 10 min each
deploy/loadtest/run.sh <ssh host> --down                                   # remove what an interrupted run left
```
The stack does not start when somebody is playing on the live site, when cloudalert is not active, or when the port or the directory is taken. At the end, also after Ctrl-C or an error, the logs are collected, the stack is removed with its volume, and what is left is printed (must be `0 containers, 0 volumes`). Results go to `packages/server/load/out/vps-<time>/` (the workflow's artifact `load-test`), one directory per part: `report.md`, `report.json`, `host.txt`, `monitor.tsv`, `containers.log`, `web.log`, `web-access.log`, and `timeline.tsv`, `http.tsv`, `drops.tsv` for the release run (its stack's logs are in the directory of the quota it ran on).

Agree the time first: nobody should be playing (the watchdog stops the test when somebody starts), the test takes CPU from the live site for three hours, and updates of the site wait until it ends.

## The release run
`run.sh … release` does the phases of spec #127 decision 3 in one go:
1. **Steps with the live quota** (one core per server slot): 25, 50, 100 matches, 7 min each. `quota-1/monitor.tsv` has the CPU throttling counters of every container.
2. **The same steps with a wider quota** (`LOAD_SOAK_CPUS`, default 2 cores per slot): the difference in event-loop lag is what the quota costs (`docs/ops/release-capacity.md`).
3. **Soak** on that stack: 100 matches of 20 minutes for 2 hours. The first 100 arrive evenly over the first 20 minutes, so that their ends, and the new matches after them, stay spread like players' are (started together they all turn over in the same minute: the 27.12 run, `docs/ops/release-capacity.md`). A finished match is followed by the hub calls and a new match. After the 2 hours nothing new starts and the matches in play end on their own time (up to 24 minutes more, `--wind-down`; a short local run takes `--wind-down 0`), so their players reach the hub one by one and not all in one second (the 29.12 run). Latency, loop lag, HTTP times and memory are judged on the 2 hours; drops, rejections, stalls and errors count to the last match. The memory of a server process may grow at most 10% over the quiet part: from one generation of matches (20 min + the last round) after the process got its matches, so after the old slot of the deploy is gone, never before minute 30, to the restart. Start failures and HTTP errors in the 3 minutes after the deploy or the restart belong to that phase and fail it; the soak's HTTP p95 counts the calls outside those minutes. Under the soak:
   - **Spike** at 25 min: +50 matches within 2 minutes; they end with their 20-minute limit and are not replaced. Pass: p95 within the rule while they arrive, and back to the numbers before the spike once they are gone.
   - **Deploy** at 40 min: `rollisle-loadtest roll` does what `rollisle-deploy` does on an update: the same version starts in the free slot, Caddy reloads (here always; on the live site only for a changed Caddyfile), the old slot is asked to drain. Pass: no socket drops, no new match on the old slot, a join to a match of the old slot (a spectator through Caddy) reaches it, and the old slot exits by itself when its matches end.
   - **Restart** at 1 h 45 min: `rollisle-loadtest restart` kills the running slot's process and starts it again. Pass: every dropped client of a running match is back in its seat (the browser's rejoin by match id), p95 within 20 s, no match stalls, no start failure and no HTTP error in its 3 minutes. A socket in a room whose match had not started yet has no seat to come back to: it is reported (`lobbyDrops`), and its match fails as a start failure.

`packages/server/load/release.ts` keeps one row per 5 s (`timeline.tsv`) and judges each phase from the rows (`judgeRelease`). `http.tsv` has every HTTP call (sent at, path, ms, status) and the report sums them by part of the run and by path with the slowest calls; `drops.tsv` has every dropped socket with its role (seat, spectator, lobby), the outcome (back, lost, closed by the run while coming back) and the last failed join's error. `web-access.log` is the load stack's Caddy access log (duration per request, as Caddy saw it; no headers, the path token taken out): set against `http.tsv` it splits a slow call into the network and the server. Client latency is seen from the generator and includes its network to the VPS (`networkMs` in the report is the plain round trip measured before the load).

## Watchdog
`monitor.sh` runs on the VPS as the transient unit `rollisle-load-watch` for the whole test. Every few seconds it logs load, free memory and disk, cloudalert's state, the live site's open game connections, CPU and memory of every container and the CPU throttling of the load stack's containers. It stops the load stack when cloudalert is not active, when available memory falls under 10% of the machine (at least 300 MB), when the disk has under 1 GB free, or when somebody starts to play on the live site. After `LOAD_MAX_SEC` (4 hours) it removes the stack by itself, so a lost session leaves nothing running.

## What the numbers do not include
- TLS: the load stack speaks plain HTTP (ports 80 and 443 belong to the live site). Caddy's share of the work is otherwise the same.
- The rate-limit counters in Postgres: loopback requests skip them (a few small writes per player per match).
- The client-observed latency includes the generator's own network to the VPS; the pass rule of #76 assumes a generator in the same region, and a GitHub runner is on another continent. Read the server-side latency first.

## Results
Recorded in `docs/ops/release-capacity.md` after the measured run.
