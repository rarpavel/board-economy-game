# 90 · Motion engine requirements R3-M1…R3-L6

Issue #90 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
The eight items the motion prototype does not implement work in the client motion module, each covered by a test or a recorded check.

## Context
- docs/product/motion-engine-requirements.md items 1–8 and «Перевірка» (≥55 fps, p95 frame ≤20 ms, 0 frames >50 ms on a real weak Android).
- Design audit D4 round 3 (project files `audit-design/r3-4/findings.md`), where these items were moved from the prototype to the engine.
- Code: #88 `motion/` (timing table, camera system, skip), #89 modes, #79 bench page.

## Requirements → implementation → check
| # | Requirement | Implementation | Check |
| --- | --- | --- | --- |
| 1 | Camera follows the path, not the chord (R3-M1); token ≤0.35 of half-screen from the frame centre on any move; zoom may drop to ~1.3 for moves ≥9 cells | Camera target = the token's current path point; critically damped spring (no overshoot) with lag ≤120 ms; zoom 1.6, or 1.3 when `n ≥ 9` | Fake-ticker test samples every frame of moves n = 2…12 from every start cell: max distance token↔centre ≤0.35 × half viewport |
| 2 | Fast mode groups hops from 8 cells (R3-M2); ≥100 ms per visible hop | `fast` and `n ≥ 8`: hops of 2–3 cells (`ceil(n/4)` visible hops, last one lands on the arrival cell) | Unit: visible hop count and each hop ≥100 ms for n = 8…12 |
| 3 | «Менше руху»: camera on the arrival cell first, then the token fades in 200 ms (R3-L1) | Order in the `reduced` timeline | Timeline order test |
| 4 | Dice and sum in the screen layer: die ≥32 px at 360×640, sum text ≥14 px (R3-L2) | Screen container, sizes from tokens | Playwright at 360×640 measures die and text boxes |
| 5 | Dice sum visible ≥600 ms from its appearance; a new roll cancels the previous timer (R3-L3) | Sum hold timer owned by `motion`, cancelled on the next `DICE_ROLLED`; skip does not shorten it below 600 ms | Unit with fake clock |
| 6 | Tap fast-forwards the event card and building too; the card has a back face (R3-L4) | Card and build timelines registered with `skip()`; card back from the skin pack (#84) or the UI kit | Unit: `skip()` during card flip and growth ends both at final state |
| 7 | In fast mode floating numbers and counters shrink in proportion to k (R3-L5) | Counter and float durations × k | Unit against `timing.ts` |
| 8 | Others' turn in normal mode has a landing signal: squash or dust (R3-L6) | Landing squash 260 ms + dust (particle pool) in others' timeline | Timeline test |

## Decisions
- **FPS verdict** stays a recorded manual check on the minimum Android from #7 (Pasha's device): the PR attaches the bench output (fps, p95, max, frames >50 ms) or, if #7 has not arrived, marks the item open in the PR and in #102's checklist (прийнято за дорученням Pasha). Headless CPU-throttled bench is the CI guard only.

## Acceptance criteria
- [ ] Items 1–8 implemented with the checks in the table; tests in `packages/client/src/motion/*.test.ts` and `e2e/motion.e2e.ts`.
- [ ] Bench page (#79) plays a 12-cell move in normal and fast modes; headless guard thresholds unchanged.
- [ ] PR description has the device numbers or the explicit «waiting for #7» note.

## Must not change
- Prototype timings (#88 table) and the server table (D154, D236).

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/client test -- motion
pnpm --filter @rollisle/client e2e -- motion
```

## Risks
- Spring tuning can feel laggy on 30 fps economy mode: the spring is time-based, not frame-based.

## Depends on
#89.
