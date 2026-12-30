# Capacity of the VPS (#127)

What to do when the server fills up, and what a bigger one gives: [capacity.md](capacity.md). After a run that changes the capacity, change `MATCH_CAPACITY` (`packages/server/src/capacity.ts`).

## Release run, 29–30.12.2026: 100 matches pass as a step, the two hours are red in two places

Run [52636827858](https://github.com/rarpavel/board-economy-game/actions/runs/52636827858) (23:27–02:26 UTC), server build `13b4ca42`, with everything listed under 29.12 below, on the live limits (Postgres 1 core, a slot 2). Generator: a GitHub runner, 133 ms to the VPS on a warm connection. Full report: comment on #127. No limit was changed.

| Matches | Sockets | Action, server p95 / p99 ms | Journal write p95 ms | HTTP p95 on the server, ms | Loop lag p99 peak ms | Server CPU, % of one core | Result |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 25 | 53 | 10 / 22 | 23 | 60 | 23 | 10 | pass |
| 50 | 105 | 10 / 19 | 23 | 61 | 23 | 14 | pass |
| 100 | 210 | 9 / 17 | 24 | 63 | 33 | 23 | pass |
| 200 | 420 | 9 / 18 | 36 | 167 | 60 | 38 | fail: loop lag > 50 |

| Phase, 100 matches for 2 h | Result | Numbers |
| --- | --- | --- |
| Soak | fail: loop lag p99 86 ms > 50 | 629 of 629 matches finished, 87 623 actions, client p95 143 ms with 133 of network, HTTP p95 218 ms on the server, memory +0.1% |
| Spike +50 | pass | client p95 147 ms at 150 matches, 142 before |
| Deploy | fail: HTTP p95 403 ms > 300 in its 3 minutes | 0 dropped sockets, 175 calls, about 150 matches on the machine then |
| Restart (kill -9) | pass | 210 of 210 clients back, p95 17.2 s |

0 matches lost, 0 HTTP errors.

- **Against 22.12 and 29.12:** 200 matches had HTTP p95 of 22 s, now 167 ms; journal write p95 there 381 → 36 ms. The database is no longer what gives first. 100 matches fail no rule as a step for the first time.
- **What gives first now** is the one Node process pausing: over the limit at 200 as a step, and at times in the soak. Players hardly see it: actions stay at 9–10 ms at p95 on every step.
- **Where the soak goes over** (`release-timeline.tsv`): mostly with 123–150 matches on one process, in the spike and just after it; the 86 ms came at 1581 s, while the spike was adding matches (131 on the process). With 90 or more on one process, before the spike and after the old slot was gone (300–1500 s and 3700–6300 s), 2 of 563 samples are over 50 ms (51.0 and 55.8), p95 33–35 ms; one more, 67.5 ms, came 20 s after the kill -9, where the rule is not applied. What the process did in those samples is not known: match ends are not in most of them.
- **Where the deploy goes over**: the first calls after the switch, 22–26 s into it, on a process that has just started: friends, inbox and items at 390–500 ms. In its first 30 s p95 is 438 ms, in the rest 356 ms, against 227 ms before it with the same matches. A cold process is the likely cause, not a proven one; 175 calls are few.
- **`MATCH_CAPACITY` = 70**: the largest passing step less 30 %, the report's own figure. Not 100: even without the spike the soak went over the lag rule twice there. 70 has had no run of its own.

## Release run, 28–29.12.2026: red in two places

Run [52408383714](https://github.com/rarpavel/board-economy-game/actions/runs/52408383714) (23:27–02:22 UTC), plan `release` with the fixes listed under 27.12 below. Generator: a GitHub runner, 99 ms to the VPS on a warm connection. Full report: comment on #127. No limit was changed.

| Part | Result | What it is |
| --- | --- | --- |
| Steps, 25 and 50 matches | pass on both quotas | |
| Steps, 100 matches | quota-1: loop lag 65.9 ms, HTTP p95 431 ms; quota-2: loop lag 36 ms, HTTP p95 766 ms | match ends and hub queries (below) |
| Soak, HTTP p95 8361 ms | the last second of the run | the generator: it left all matches still in play at 7200 s, and their 183 clients opened the hub at once, 4 calls each. Without that second p95 is 710 ms, still over 300 |
| Soak, loop lag p99 131 ms | at 2758 s, the old slot with 120–150 matches | match ends (below); at most 91 ms on the new slot with 100 |
| Soak, memory | pass: +0.7% | |
| Spike +50 | pass | |
| Deploy | fail only on HTTP p95: 1066 ms; 0 dropped sockets | hub queries |
| Restart (kill -9) | pass: 210 of 210 clients back, p95 17.6 s | |

0 matches lost, 0 HTTP errors. Strict capacity by the steps: 35 matches per process (50 × 0.7).

### HTTP: the server's time next to the generator's
Server = duration in the load stack's Caddy log; generator = the report, network and connection set-up included, with the burst of the last second.

| Calls | Server p50 / p95 ms | Generator p50 / p95 ms |
| --- | --- | --- |
| `/api/friends` | about 120 / 500–900 | 374 / 13 807 |
| `/api/items` | about 120 / 500–900 | 370 / 11 682 |
| `/api/inbox` | about 120 / 500–900 | 392 / 9700 |
| `/api/config` | 7 / 49 | 113 / 399 |

- The server's numbers for the three hub calls are given for them together. Whether they include the last second was not noted.
- So the network alone takes a call that costs the server nothing (`/api/config`) over the 300 ms at p95, and the hub calls are over it on the server too: each made 6–8 queries one after another, with Postgres at its half core (throttled 197 s over the run).
- Decided 29.12 (Pasha): the 300 ms limit reads the time on the server, and the time with the network is shown next to it. The limit itself and every other limit stay. This run was judged by the generator's time; by the server's the hub calls would have failed too.

### Loop lag: the end of a match
- The 160 five-second samples over 40 ms (of 1350) hold 1.26 match ends each, against 0.39 on average.
- At the end of a match the whole journal was replayed twice in one go, for the profile and for the results' role line, and every other match of the process waited.

### Changed after this run
1. One statement per journal write instead of five round trips (#1024); hub indexes and fewer queries (#1023).
2. Match results in 5 ms slices, batched socket writes, a cheaper state copy (#1031). Locally, with #1024 and #1031 together, 100 accelerated matches that end close together: event-loop stalls of 10 ms and more 113 → 12, lag p99 peak 23.6 → 16.4 ms.
3. The generator lets the last matches end on their own time (#1036).
4. The HTTP limit reads the time on the server: every call carries an id, and its duration comes from the load stack's Caddy access log. A run whose log misses more than 1% of the calls fails as not measured.
5. More room for the database and for a slot, and a cheaper move write (З882, below).

## Database limit and move write, 29.12.2026 (З882): measured locally; on the VPS in the run above

Local Docker, 100 accelerated matches (`ROOM_TIME_SCALE=0.2`, `--think 400-1600`, about 135 moves written a second), 170 s with everyone playing and match ends in it. This machine's cores are faster than the VPS's, so Postgres got a smaller limit: 0.17 of a core stands for the live 0.5 and 0.34 for 1.

| Postgres limit | Move write | Postgres CPU, % of one core | Postgres throttled in 170 s | HTTP p95 / worst ms |
| --- | --- | --- | --- | --- |
| 0.17 | as before | 12 | 31.6 s | 897 / 1853 |
| 0.17 | named statement | 9 | 13.6 s | 160 / 768 |
| 0.34 | named statement | 9 | 1.9 s | 48 / 186 |

- One run each. Postgres was at about 70% of its limit on average and still throttled a fifth of the time: several connections work at once and spend a period's quota early, then everything waits. This fits the hub's 500–900 ms on the VPS on 29.12; the next run there shows whether it was all of it.
- Nearly all of its work is the write after each move. Parsing and planning that statement anew each time was 27% of its cost: 1.05 → 0.77 ms of Postgres CPU per write (5000 writes, four rounds). It now runs under a name, planned once per connection. What is written, and when it counts as saved, did not change.
- The game server measured every state message as JSON only to log one that is too large: 4.8% of its CPU. Every 17th is measured now: 1.0%.
- Looked at and left alone: `StorageHealth.refresh` and `holdings()` do not show up in the profile at 100 matches. Writing the match's config once instead of in every snapshot would save up to about a quarter of a write more, but it changes what a recovery reads.

**Limits now:** Postgres 1 core instead of 0.5, a server slot 2 instead of 1, the same in the load stack. A slot at 2 is what quota-2 of the two VPS runs measured: in the steps, loop lag at 100 matches was 51.5 and 65.9 ms at 1 and within the rule at 2; on 27.12 the slot was throttled 15.5 s in 25 min at 1 and never at 2. It is no cure for the long pauses of the soak, which were the same on both. **cloudalert:** the limits are ceilings, and `cpu_shares`, which decide who gets the processor when it is short, stay as they were, half of any other service. The old ceilings already added up to the whole machine, so its guaranteed part does not shrink. It used about 7 s of CPU per run on 22.12.

## Release run, 27.12.2026: red, and why

Run [52177803219](https://github.com/rarpavel/board-economy-game/actions/runs/52177803219) (22:00–00:55 UTC), plan `release`, server build `658964bc`, the same VPS and limits as below except the server slot: quota-1 = 1 CPU per slot, quota-2 and the release run = 2 CPUs per slot. Generator: a GitHub runner in the US, 160 ms to the VPS on a warm connection (`networkMs`). Report and files: comment on #127 and the run's artifact (`release/timeline.tsv`, `quota-2/monitor.tsv` and `containers.log` hold the release run too, it ran on the quota-2 stack).

| Part | Result | What it is |
| --- | --- | --- |
| Steps, quota-1 and quota-2 | HTTP p95 331–345 ms at 25 and 50 matches, 587 / 919 ms at 100; everything else passes, loop lag 51.5 ms at 100 on quota-1 | network of the generator at 25–50 (below); real queueing at 100 |
| Soak, memory +17% | 228 → 264 MB on server-b from 4500 s to 6296 s | warm-up of the new slot, not a leak (below) |
| Soak, 4 matches not started, 3 HTTP errors | all at 6301–6316 s | the restart, counted in the soak |
| Soak, loop lag p99 205.9 ms | peaks at the moments when 100 matches end and start again together | partly the generator's lock-step, partly real cost of match start and end |
| Soak, HTTP p95 11 356 ms | not located: the run keeps no time per call | open, needs data (below) |
| Spike +50 | pass | |
| Deploy under load | pass: 0 dropped sockets, old slot empty after 1222 s | |
| Restart (kill -9) | 203 of 206 clients back, p50 19.8 s, p95 21.2 s, max 21.4 s against 20 | real, close to the limit |

No limit was changed. Each point below says what the data shows and what it does not.

### HTTP p95 at 25 and 50 matches: the generator's network
- At 25 matches the server answers actions in 6 / 18 ms (p50 / p95) and its CPU is at 12%, yet HTTP p95 is 331–345 ms.
- `networkMs` (160 ms) is a call on a warm connection. The HTTP calls of the scenario come minutes apart per player, and two or three go in parallel, so nearly each one opens a new TCP connection: 2 round trips, about 320 ms, before the server does anything. 345 − 320 ≈ 25 ms is the server's part.
- The same pattern in the earlier runs: 22.12 from a Mac at 55 ms gave 179 ms; the 23.12 trial from a runner at about 121 ms gave 282 ms.
- So at 25–50 matches the rule of 300 ms reads where the generator stands, not the server. At 100 matches HTTP p95 is 587 / 919 ms, 270–600 ms above the two round trips: that part is real (below, Postgres).
- Fix in the measurement, not in the limit: time the server's side (a duration per request in the load stack's Caddy log, or a server histogram) or subtract the connection set-up per call, and keep 300 ms for that number.

### Memory: a plateau, not a leak
- server-a (the slot before the deploy): 233 MB at the start, 285 MB once it held 150 matches (1310 s), then 285–287 MB for 2300 s, two full generations of 20-minute matches.
- server-b (after the deploy): it took all matches at about 3920 s (old slot gone), grew with its first generation to 263 MB (5155 s) and stayed at 263–267 MB until the restart, 1140 s with the next generation.
- The verdict's window starts 30 min after the deploy command (4500 s), but the new slot had all matches only from 3920 s, so the window starts inside its warm-up. Over the warm part (5150–6290 s) the growth is 2%.
- Caveat: this is process RSS; the heap is not sampled. A leak smaller than about 1% per hour would not show in 2 h.
- Fix in the run, not in the limit: start the window 30 min after the old slot is gone, and move the deploy earlier (for example 1800 s) so that at least 10 min of warm process stay before the restart.

### Loop lag
- The 100 matches of the soak start together, so they also end and start again together every 20 min (1240–1330 s, 2520–2630 s, 3740–3850 s, 5030–5160 s, 6250–6320 s), about 100 match ends and starts in 90 s, more than 10 times the rate of real players with the same peak.
- In these waves (391 samples of 5 s): p95 106 ms, peak 205.9 ms (1289 s, while 100 matches turned over next to the 50 of the spike on one slot).
- Outside them (850 samples): p95 42 ms, peak 78 ms, 17 samples over 50 ms, 11 of them while one slot held 150 matches.
- The CPU quota is not the cause: on quota-2 the server was throttled 0 ms over the whole 2.5 h (quota-1: 15.5 s over 25 min), and the lag is the same. This rejects the leading candidate of 22.12 (item 1 below).
- So there is real synchronous work at match end and start, worth a profile, and the soak exaggerates it by starting all matches in lock-step. Fix in the run: give each match a random phase (start spread over the first 20 min). Not a reason to relax the 50 ms rule.

### Postgres at its half core
- On quota-2 Postgres was throttled 197 s over 2.5 h, up to 1.6 s in a 6 s window during the turnover waves; the host's load average went up to 3.8 on 2 vCPUs then. The live stack has the same limit (0.5 CPU).
- This fits the HTTP queueing at 100 matches and the journal write p95 (73 ms at 100). It is the same limit as in item 2 below.

### HTTP p95 11.4 s in the soak: not found yet
- The run keeps all HTTP times in one list without time or path, and the load stack's Caddy log holds only errors (the last minutes). So the slow calls cannot be placed.
- What is known: 8712 calls, so at least 435 took 11.4 s or more; match replacements in the waves finished within 5–10 s each, so the calls that start a match were not that slow on average; 11.4 s is close to Caddy's `lb_try_duration 10s` plus the network, which is what a call gets when no slot passes the health check (`/healthz/accepting`, every 3 s).
- Hypothesis to check, not a finding: calls held by Caddy while no slot accepts (around the deploy, the restart, or health checks that time out under load).
- Needed before the next run: time and path for each HTTP call in the report, and Caddy's access log (duration per request) in the load stack's logs.

### Restart: 21.2 s
- Clients came back in a narrow band, 19.8–21.4 s, so the time is fixed costs, not load: the container restarts and the server restores 96 matches in 4.5 s before it listens (`containers.log`), Caddy sees the slot again at its next health check (up to 3 s), and the client retries every 3 s after its first attempts.
- 3 clients not back in 180 s: the restart at 6300 s fell into a turnover wave; 4 matches finished during the 15 s without a server and the run saw 7 `MATCH_FINISHED` rejections. Likely these are seats whose match ended meanwhile, but the report does not say which clients they were.
- Candidates for the 1.2 s: restore matches in parallel or before the container counts as started, a shorter health interval for the slot that was down, a shorter last retry step of the client. Each is a change of the game, to be decided; the rule stays at 20 s.

### Before the next release run
1. Load client: random phase per match; restart-time failures counted in the restart phase; memory window from 30 min after the old slot is gone, deploy at 1800 s; time and path per HTTP call; HTTP verdict on the server's side or with connection set-up taken out.
2. Load stack: Caddy access log with durations in the collected logs.
3. Then the full run again at a time agreed with the merges.

## 22.12.2026: capacity steps

Measured 22.12.2026 on the playtest VPS with `deploy/loadtest/run.sh` (`docs/ops/load-test.md`), server build `1bbf9c2`. Scenario `release` of #127: per match 2 load clients that play like the medium bot with 2–8 s of thinking, 2 room bots, a spectator in every tenth match, plus the HTTP calls of a player around the match. 10 minutes per step. The generator ran on a Mac on a home connection (about 55 ms to the VPS).

### Setup
| | |
| --- | --- |
| Machine | Hetzner, 2 vCPU (Xeon Skylake), 3.8 GB memory, shared with cloudalert and the idle playtest stack |
| Game server | one Node process, container limit 1 CPU and 1 GB |
| Postgres 17 | container limit 0.5 CPU and 512 MB |
| Caddy | container limit 0.5 CPU and 256 MB, plain HTTP |
| Steal time during the run | 0 |

### Numbers (second run, no deploy during it)
| Matches | Sockets | Action latency, server p95 / p99 ms | Client p95 ms | HTTP p95 ms | Journal write p95 ms | Loop lag p99 peak ms | Server CPU, % of one core (avg / peak) | Postgres CPU (avg / peak) | Server memory | Rules of #76/#127 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 | 53 | 13 / 23 | 136 | 179 | 38 | 23 | 14 / 90 | 6 / 31 | 18% of 1 GB | pass |
| 50 | 105 | 10 / 22 | 138 | 187 | 42 | 66 | 20 / 58 | 10 / 44 | 20% | fail: loop lag > 50 |
| 100 | 210 | 10 / 22 | 139 | 327 | 78 | 56 | 35 / 102 | 18 / 40 | 21% | fail: loop lag, HTTP p95 > 300 |
| 200 | 420 | 10 / 23 | 147 | 22 185 | 381 | 170 | 59 / 100 | 34 / 55 | 25% | fail: loop lag, HTTP p95 |

At every step: 0 dropped sockets, 0 matches that failed to start, 0 HTTP errors, 0 non-game rejections, no storage pause. The machine kept at least 2.5 GB of memory available; cloudalert stayed active and used about 7 s of CPU per run. Load average reached 3.9 on the 2 vCPUs at 200 matches.

The first run (06:46–07:10 UTC) gave the same picture for 25 and 50 matches (loop lag 24 and 64 ms); two playtest deploys restarted containers during it, so it is not used above.

### Reading
- **By the strict rules the capacity is 25 matches** (× 0.7 = 17): from 50 matches on the event-loop lag peak is over 50 ms. This is not a lack of CPU on average (20% of a core at 50 matches) and not a noisy neighbour (steal 0): the Node process has short stalls. Their cause is not known yet. Candidates: the container's CPU quota throttling the process when the main thread and the GC threads run together, or one synchronous piece of work (snapshot serialisation, match start).
- **What players see stays good up to 100 matches:** actions are answered in 10 ms at p95 and 23 ms at p99 on every step, including 200. At 100 matches the HTTP calls around a match are slightly over the rule (327 ms against 300).
- **Between 100 and 200 matches Postgres runs out first**, at its own limit of half a core: journal writes go from 78 to 381 ms and the HTTP calls (sign-in, hub) queue up to 22 s. The game server itself is at about half of its core at 200 matches, so the single Node core would end at roughly 350–400 matches if nothing else stopped it earlier.
- **Memory is not a limit**: 250 MB for the server at 200 matches.

### Against the release target
The target of #127 is 100 concurrent matches, which is the expected peak of 25 matches times 4 for a spike. The expected peak passes every rule. The 4× spike plays well but does not pass the rules (loop lag, HTTP p95 by 9%).

### What would raise it
1. Find and remove the event-loop stalls. Until then the strict capacity stays 25. What is known (22.12, local Docker on a faster CPU): with the same limits 25 and 50 matches show no stalls (loop lag 13–14 ms, which is the monitor's own 10 ms tick). With the server's quota cut to 0.3 CPU, so that it sits at about 20% of its quota like on the VPS, the same picture appears: action latency unchanged (p95 5 ms), average CPU low, and separate 5-second windows with a loop lag of 90–100 ms, the length of one quota period; the container's counters showed 356 throttled periods, 29 s in total, over that run. So the leading cause is the container's CPU quota pausing the process when its threads (main, GC, I/O pool) spend a period's quota at once. `monitor.tsv` now records the throttling counters of each container; the next run on the VPS confirms or rejects this there. If confirmed, the fix is a wider quota for the server (2 CPUs with the same low `cpu_shares`, so cloudalert keeps priority), not code.
2. Give Postgres more than half a core. (Written on 22.12: only with a bigger plan, 4 vCPU. Since 29.12 it has one core on this machine: З882 above.)
3. More than one core for the game means several game processes, which is the D189 work (lease, routing, shared presence). Not needed below roughly 300 matches.

A bigger plan alone does not fix item 1 and is not needed for the expected peak.

### Not measured yet
Soak for 2 hours, spike, a deploy and a restart under load (#127 decision 3): after the update without interruptions is on the VPS. TLS was not in the path. Re-run after any change of the limits, of journal writes or snapshot size, and after a 20% engine slowdown in the bench.
