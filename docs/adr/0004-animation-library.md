# ADR 0004: Animation library: GSAP on the PixiJS ticker

- Status: Accepted 17.12.2026 (recommended option, accepted on Pasha's delegation). FPS check in the MVP step 1 spike (D189).
- Inputs: docs/product/motion-engine-requirements.md; design audit D4 "For the engine" (single ticker with time scale, presentation queue from server events, skip by tap, world and screen spaces, particle pool ≤40); prototype v3.1 is the timing reference.

## Context

Motion needs: overlapping phases inside one move (D4 H1), a global speed for "normal / fast / no animation" modes (D173), tap-to-skip that jumps to the end state (H3), catch-up when server events arrive faster than the show (H4), and one clock for board (PixiJS) and HUD.

## Decision

- **GSAP core** (`gsap`) for tweens and timelines on PixiJS display objects and DOM HUD, driven from the PixiJS ticker (one tick source). Each server event becomes one timeline in a presentation queue; modes set `timeScale`; skip = `progress(1)`; catch-up = raise `timeScale` of queued timelines.
- **Frame animations** (dice, buildings, particles): PixiJS `AnimatedSprite` from spritesheets in the skin pack.
- **Not in MVP**: Spine (paid runtime licence), Lottie (extra runtime, weak with the PixiJS scene). Revisit for skins after MVP.
- All GSAP use stays inside the client `motion` module (the presentation queue); other code calls the queue, not GSAP directly.

## Why

- Timelines with labels, overlap, `timeScale` and `progress` map 1:1 to the D4 requirements; writing our own tween/timeline system costs weeks.
- GSAP has been free for commercial use since 2025 (Webflow standard "no charge" licence, all plugins included).

## Risks

- The GSAP licence is proprietary and Webflow may change it; older versions keep their terms. Keeping GSAP inside one module keeps a later swap local.
- No game state in animation callbacks: the server state opens buttons, not the end of a tween (D4 H4).

## Consequences

- Dependency `gsap` is added with the client scaffold, through the normal ask-first rule for dependencies (AGENTS.md).
- Animation durations that affect timers come from the server table (D154, D236), not from client tweens.

## Amendment 20.12.2026: the island's «life» on a still board (island plan I-M5, decision О8)

- Island audit 3 C1: the board is still about 79 % of a match, and with the ticker running only while the queue plays the island looked dead between turns.
- **Change:** besides the board ticker, which still runs only while the motion queue, the camera or a tap hop moves something, a match board has a second, slow clock for the life layer (`board/life.ts`, `LifeClock`). It is an animation-frame loop that steps and draws only when 1/30 s has passed (1/15 s in «Економія»), which is every second frame on a 60 Hz display. The frames in between only check the time and paint nothing, and no timers are used (diorama.test.ts). It runs only in «Звичайні» and «Швидкі» animations and never in a hidden tab. While the board ticker runs, the slow clock's frames do nothing and the board ticker steps the layer, so only one of them draws at a time.
- **What moves:** only transforms and alpha of objects drawn once: two layers of ripples, owners' flag cloths, the active token's breathing, smoke puffs and a gull from a small pool (12 puffs, 4 in low power). No Graphics is redrawn per frame, and the island's cached texture is never touched. There is no randomness: phases come from cell indices and fixed sequences.
- **Off by default:** `BoardView.setLife(true)` comes from the match (`useBoardEvents`). The diorama bench keeps its check that an idle board requests no frames. The life bench (`bench/life.html`) measures the slow clock's frames per second, the CPU time of one frame and the draw calls.
- **Still to do:** a measurement on a real phone. Headless numbers do not show battery.

## Amendment 28.12.2026: a skin's own life (spec §25 З610)

- The slow clock also steps the attached skin's own module (`board/skinLife/<id>.ts`), loaded with a dynamic import the first time it may run. The same limits hold: transforms and alpha of objects drawn once, no timers, no randomness. One addition: `Warp` moves the 154 corners of one textured grid per frame, to bend a picture of the pack (a breathing dragon) without new art.
- It does not run in «Економія» or after the board's own step down, where the island's shared life goes on at 15 fps.
- `e2e-bench/skin-life.e2e.ts` guards its frame rate, CPU time and draw calls.
