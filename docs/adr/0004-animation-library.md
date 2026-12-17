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
- Dependency `gsap` is added with the client scaffold (ask-first for dependencies is covered by this ADR's acceptance).
- Animation durations that affect timers come from the server table (D154, D236), not from client tweens.
