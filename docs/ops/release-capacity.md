# Capacity of the VPS (#127)

Measured 22.12.2026 on the playtest VPS with `deploy/loadtest/run.sh` (`docs/ops/load-test.md`), server build `1bbf9c2`. Scenario `release` of #127: per match 2 load clients that play like the medium bot with 2–8 s of thinking, 2 room bots, a spectator in every tenth match, plus the HTTP calls of a player around the match. 10 minutes per step. The generator ran on a Mac on a home connection (about 55 ms to the VPS).

## Setup
| | |
| --- | --- |
| Machine | Hetzner, 2 vCPU (Xeon Skylake), 3.8 GB memory, shared with cloudalert and the idle playtest stack |
| Game server | one Node process, container limit 1 CPU and 1 GB |
| Postgres 17 | container limit 0.5 CPU and 512 MB |
| Caddy | container limit 0.5 CPU and 256 MB, plain HTTP |
| Steal time during the run | 0 |

## Numbers (second run, no deploy during it)
| Matches | Sockets | Action latency, server p95 / p99 ms | Client p95 ms | HTTP p95 ms | Journal write p95 ms | Loop lag p99 peak ms | Server CPU, % of one core (avg / peak) | Postgres CPU (avg / peak) | Server memory | Rules of #76/#127 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 | 53 | 13 / 23 | 136 | 179 | 38 | 23 | 14 / 90 | 6 / 31 | 18% of 1 GB | pass |
| 50 | 105 | 10 / 22 | 138 | 187 | 42 | 66 | 20 / 58 | 10 / 44 | 20% | fail: loop lag > 50 |
| 100 | 210 | 10 / 22 | 139 | 327 | 78 | 56 | 35 / 102 | 18 / 40 | 21% | fail: loop lag, HTTP p95 > 300 |
| 200 | 420 | 10 / 23 | 147 | 22 185 | 381 | 170 | 59 / 100 | 34 / 55 | 25% | fail: loop lag, HTTP p95 |

At every step: 0 dropped sockets, 0 matches that failed to start, 0 HTTP errors, 0 non-game rejections, no storage pause. The machine kept at least 2.5 GB of memory available; cloudalert stayed active and used about 7 s of CPU per run. Load average reached 3.9 on the 2 vCPUs at 200 matches.

The first run (06:46–07:10 UTC) gave the same picture for 25 and 50 matches (loop lag 24 and 64 ms); two playtest deploys restarted containers during it, so it is not used above.

## Reading
- **By the strict rules the capacity is 25 matches** (× 0.7 = 17): from 50 matches on the event-loop lag peak is over 50 ms. This is not a lack of CPU on average (20% of a core at 50 matches) and not a noisy neighbour (steal 0): the Node process has short stalls. Their cause is not known yet. Candidates: the container's CPU quota throttling the process when the main thread and the GC threads run together, or one synchronous piece of work (snapshot serialisation, match start).
- **What players see stays good up to 100 matches:** actions are answered in 10 ms at p95 and 23 ms at p99 on every step, including 200. At 100 matches the HTTP calls around a match are slightly over the rule (327 ms against 300).
- **Between 100 and 200 matches Postgres runs out first**, at its own limit of half a core: journal writes go from 78 to 381 ms and the HTTP calls (sign-in, hub) queue up to 22 s. The game server itself is at about half of its core at 200 matches, so the single Node core would end at roughly 350–400 matches if nothing else stopped it earlier.
- **Memory is not a limit**: 250 MB for the server at 200 matches.

## Against the release target
The target of #127 is 100 concurrent matches, which is the expected peak of 25 matches times 4 for a spike. The expected peak passes every rule. The 4× spike plays well but does not pass the rules (loop lag, HTTP p95 by 9%).

## What would raise it
1. Find and remove the event-loop stalls. Until then the strict capacity stays 25. What is known (22.12, local Docker on a faster CPU): with the same limits 25 and 50 matches show no stalls (loop lag 13–14 ms, which is the monitor's own 10 ms tick). With the server's quota cut to 0.3 CPU, so that it sits at about 20% of its quota like on the VPS, the same picture appears: action latency unchanged (p95 5 ms), average CPU low, and separate 5-second windows with a loop lag of 90–100 ms, the length of one quota period; the container's counters showed 356 throttled periods, 29 s in total, over that run. So the leading cause is the container's CPU quota pausing the process when its threads (main, GC, I/O pool) spend a period's quota at once. `monitor.tsv` now records the throttling counters of each container; the next run on the VPS confirms or rejects this there. If confirmed, the fix is a wider quota for the server (2 CPUs with the same low `cpu_shares`, so cloudalert keeps priority), not code.
2. Give Postgres more than half a core. On this 2-vCPU machine that takes CPU from cloudalert, so it goes with a bigger plan: 4 vCPU, Postgres limit 1.5, server limit stays 1 (one Node process uses one core).
3. More than one core for the game means several game processes, which is the D189 work (lease, routing, shared presence). Not needed below roughly 300 matches.

A bigger plan alone does not fix item 1 and is not needed for the expected peak.

## Not measured yet
Soak for 2 hours, spike, a deploy and a restart under load (#127 decision 3): after the update without interruptions is on the VPS. TLS was not in the path. Re-run after any change of the limits, of journal writes or snapshot size, and after a 20% engine slowdown in the bench.
