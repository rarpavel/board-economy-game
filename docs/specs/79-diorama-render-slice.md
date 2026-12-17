# 79 · Client: diorama render of the art slice within 5 MB

Issue #79 (stage B). Spec status: agent-ready, 17.12.2026; the frame-time measurement needs the minimum Android from #7 (Pasha). **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation.

## Goal
The match board renders the stage B art slice (one group with its 4 building states, one event card, one character) as the isometric diorama, loaded from the skin pack of #77, within 5 MB to the first frame and smooth on the minimum Android. The render structure is the one the whole skin will use in stage C.

## Context
- Spec §16в step 4 (Р7-П2, D190: «зріз вкладається в бюджет 5 МБ до першого кадру»), §14 (2.5D isometric diorama), §15 (3 upgrade stages + star on the third, D170, D204), D189 (spike criteria).
- docs/product/motion-engine-requirements.md («Перевірка»: ≥55 fps, p95 frame ≤20 ms, 0 frames >50 ms on a real weak Android).
- Design audit D4-M9 / «Для рушія» (/mnt/project-files/audit-design/4/findings.md): one ticker with a time scale; display queue from server events; world and screen spaces apart; camera as a system; particle pool ≤40 (≤16 in economy); dice as frames; Y-sorting; background at a low rate; DPR ≤2 on weak devices; tap response ≤100 ms.
- Design: artboard A04 «еталонний зріз» and the art bible in the Design System; field geometry stays from the grey board (shared path template).
- Code: `packages/client/src/board/pixiApp.ts` (`createBoardApp`, PixiJS AccessibilitySystem removed per ADR 0007), `boardView.ts` (grey board, renders on change, ticker only while tokens hop), `model.ts`, `path.ts`, `events/eventQueue.ts`. pixi.js 8.23.0 is already a dependency.
- Spike #8 (PixiJS diorama on the weakest Android) waits for the devices of #7; its yes/no lands in ADR 0001 «Pinned versions».

## Decisions
1. **Scope of the slice** (прийнято за дорученням Pasha): the slice group's cells (3 objects of one group, levels 0–3 with the third-stage star) use the final art from the `ua` pack (#77, #78); every other cell uses the placeholder atlas of the same pack, so the board is complete; the event card art and the character portrait show in the existing card and role panels. Animations: building growth on `BUILD` and token hops follow motion prototype v3.1 timings; the full animation system with modes is #88/#89 (stage C).
2. **Render structure** (D4-M9): `BoardScene` with `world` (isometric, Y-sorted buildings and tokens) and `screen` (dice, floating numbers) containers; one shared `Ticker` with a time scale owned by the scene, started only while something moves (keeps today's idle-render rule); a `ParticlePool` (max 40, 16 in a low-power mode) reused, never allocated per frame; textures only from atlases; no filters/blur on per-frame paths; background drawn once into a cached texture.
3. **Resolution**: `resolution = min(devicePixelRatio, 2)`; a `lowPower` flag (set when the measured p95 frame of the first 5 s > 20 ms, or `navigator.hardwareConcurrency ≤ 4` with `deviceMemory ≤ 2`) drops to 1.5 and the particle cap to 16.
4. **Loading**: the client fetches the pack manifest, verifies its signature (#77), loads `firstFrame` atlases with PixiJS `Assets`, shows the board, then loads the rest in the background. The 5 MB budget counts the client's JS, CSS, fonts and the `firstFrame` assets as transferred (compressed).
5. **Measurement harness**: a dev page `packages/client/bench/diorama.html` plays a scripted 60-s sequence (5 tokens hopping, the slice group growing 0→3, 30 particles) with no server, records frame times via `requestAnimationFrame` deltas and Pixi ticker stats, and prints fps, p95, max and frames > 50 ms; a Playwright test runs it headless with CPU throttling ×4 as a regression guard (headless numbers are not the device verdict).

## Acceptance criteria
- [ ] The grey board's geometry, owner flags, level marks and Plan layer keep working; the diorama is a skin-driven layer over the same model (`model.ts`), not a fork.
- [ ] Building levels 0–3 of the slice group render from the atlas with the star on level 3; a `BUILD` event plays the growth animation; `SELL_UPGRADE` shrinks.
- [ ] One ticker: a test asserts no `setInterval`/`setTimeout` animation in `board/` and that the ticker stops when idle (existing idle test extended).
- [ ] Particle pool never exceeds 40 objects (16 in low power) — unit test on the pool.
- [ ] Budget: a build-time script (`pnpm --filter @rollisle/client budget`) sums gzip/brotli sizes of the production JS/CSS/fonts + `firstFrame` assets and fails above 5 MB; it runs in CI.
- [ ] Bench page + headless Playwright guard: with CPU ×4, p95 frame ≤ 20 ms and no frame > 50 ms on the CI runner (if the runner cannot meet it, record numbers and keep the guard as «no regression > 20% from the committed baseline»).
- [ ] Device verdict (needs #7 hardware, `type:human` until then): the bench on the minimum Android gives ≥55 fps, p95 ≤20 ms, 0 frames >50 ms over 60 s; numbers and the device model recorded in ADR 0001 «Pinned versions» (pixi.js row) and in the PR. The PR can merge with the headless guard; the issue stays open until the device run.
- [ ] No new UI copy; alt texts of the slice come from the pack's `a11y` fields.

## Must not change
- Engine, protocol, server; the event queue contract of #50 (the board never holds the server back, Z23).
- ADR 0007: PixiJS's own accessibility stays removed; the DOM «План» layer is the accessible view.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/client test
pnpm --filter @rollisle/client budget
pnpm --filter @rollisle/client e2e -- bench
pnpm --filter @rollisle/client dev   # then open /bench/diorama.html on the device
```

## Risks
- The final slice art (#78) is Pasha's work with AI; until it lands, the placeholder atlas stands in and the budget is measured with it, then re-measured with the final art (the CI budget check catches a regression).
- WebGL context loss on Android: handle `webglcontextlost` by rebuilding textures from the loaded atlases.

## Depends on
#77 (pack and assets), #78 (final art for the slice group), #7/#8 for the device measurement.
