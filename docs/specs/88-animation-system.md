# 88 · Animation system per motion prototype v3.1

Issue #88 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes; timer durations stay on the server (D154, D236).

## Goal
A player's turn plays as in motion prototype v3.1: about 3.0 s in the normal mode, overlapping phases, one smooth camera arc with one zoom, dice and the sum in the screen layer, tap fast-forwards to the final state, input during playback is queued. Others' turns play ×0.7 without zoom.

## Context
- Motion prototype v3.1: https://claude.ai/artifact/CFBCiXRXducyCpPHi3dFp9 (copy `/mnt/project-files/design-v1/motion/index.html`). It is the timing reference (AGENTS.md Gotchas). Table `T`: normal dice 900, buy 500, build 600, rent 700, card 400, camera 420, pause factor k 1; fast 300/200/250/250/200/160, k 0.4; token move `350 + 110·n` ms clamped 500–1500 (fast `140 + 44·n`, 200–600); others' turn ×0.7, camera not zooming.
- ADR 0004: GSAP core on the PixiJS ticker, inside one client `motion` module; one timeline per server event; modes set `timeScale`; skip = `progress(1)`; catch-up raises `timeScale`.
- Design audit Z20–Z22, Z24 and D4 «Для рушія» (`/mnt/project-files/audit-design/4/findings.md`); spec §13 «Камера» (D28), §14 (response ≤300 ms), D236 (server table: roll and move 4 s, card 3 s, end of turn 1 s, camera 1 s).
- Code: `packages/client/src/events/eventQueue.ts` (pure queue with budget, ×2 catch-up, drop to final state; modes `normal | fast | off`), `board/boardView.ts`, `board/pixiApp.ts`; #79 `BoardScene` (world and screen containers, shared ticker, particle pool).

## Decisions
1. **Module** (ADR 0004): `packages/client/src/motion/` owns GSAP (`gsap` dependency added here, extra care: reason in the PR). Public API: `MotionQueue.push(events)`, `skip()`, `setMode(mode)`, `onIdle`. Nothing outside `motion/` imports GSAP; a lint rule (`no-restricted-imports`) enforces it.
2. **Timings live in one table** `motion/timing.ts`, a copy of the prototype `T` and `hopTotal`, exported as design tokens `timing.*` (the Design System «Motion» tokens). Every tween reads it; no literal durations elsewhere (test greps `motion/` for numeric `duration:` literals).
3. **A turn = one composed timeline**: dice (screen layer) → sum appears → token hops overlapping the camera arc (camera starts with the first hop, zoom 1.6 once, ends ≈5% after the token) → landing squash → follow-up (buy / rent coins / card) starting during the landing. Target total ≈3.0 s for a 7-cell move with a purchase in normal mode.
4. **Server events drive it**; buttons open from server state, never from the end of a tween (D4 H4). The existing `eventQueue.ts` stays the scheduler (budget, ×2, drop); `motion` renders each item. Animation never blocks an action: a tap on a button while a turn plays is sent at once and its result is queued after the current timeline.
5. **Skip**: a tap on the board (not on a control) or the «Перемотати» key (Esc in desktop) sets the current and queued timelines to `progress(1)` within 0.6 s total (fast-forward ×N, then snap); the dice sum still stays readable ≥600 ms (#90 item 5).
6. **Others' turns**: same timeline with `timeScale(1/0.7)` and the camera not zooming; only the moving token and the landing cell are highlighted (D28: no auto camera in others' turns beyond following at the overview zoom).
7. **Camera** (D28): a manual gesture (drag, pinch, wheel) turns auto-camera off until «Центрувати» or the player's own next turn; auto-camera is a system with a target and a spring, not per-tween code (#90 extends it to follow the path).

## Acceptance criteria
- [ ] `gsap` pinned exactly; only `motion/` imports it (lint test with a fixture that fails).
- [ ] Timing table equals prototype v3.1 `T` and `hopTotal` (unit test over n = 1…12 and all modes).
- [ ] Deterministic test with a fake ticker: a 7-cell move + purchase in normal mode ends in 2.8–3.2 s; camera has exactly one zoom-in and one zoom-out per own turn; others' turn ×0.7 with no zoom.
- [ ] Skip: after `skip()` the board matches the final server state within 600 ms; a queued second event plays after it; no tween left running (`gsap.globalTimeline.getChildren().length === 0` when idle).
- [ ] Catch-up kept: >1 turn behind → ×2, further → final state (existing `eventQueue` tests still pass unchanged).
- [ ] Input during playback: pressing «Купити» while the hop plays sends `BUY` immediately (Playwright on the grey room flow).
- [ ] Capital count-up on the results screen (missing screen C15) as a timeline: components count up in order, «Без анімацій» shows the table at once.
- [ ] Bench page of #79 extended with a scripted turn; headless frame regression guard keeps its thresholds.

## Must not change
- Server timing table (D154, D236) and timers; the event queue contract (buttons from state).
- Engine, protocol.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/client test
pnpm --filter @rollisle/client e2e
```

## Risks
- GSAP licence (ADR 0004 risks): kept inside one module.
- Real-device FPS needs the Android of #7 (Pasha); headless numbers are only a guard.

## Depends on
#79 (diorama scene, ticker, particle pool). Followed by #89 (modes) and #90 (engine requirements).
