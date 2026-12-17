# 89 · Animation modes: Звичайні / Швидкі / Менше руху / Без анімацій

Issue #89 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
Four player-selectable animation modes plus the automatic economy mode, mapped from the system reduced-motion setting, persisted, and applied to the board, HUD and cards; timers do not change with the mode.

## Context
- Spec §13 «Лічильник і доступність» (D17, D171: reduced motion = instant camera, zoom stays), «Дрібне» (D173: matrix of 5 modes, flashing ≤3/s), D32 (economy mode).
- UX spec v2 §2 «Режими анімації» (table of 5 rows; «План» is a view, not a mode; timers come from the server, D154).
- Motion prototype v3.1 (reference over the UX table where they differ, AGENTS.md): fast = durations from table `T.fast` and pause factor k 0.4 (UX v2 says ×0.5; the prototype wins as the newer, audited reference, design audit R2-4 H1–H2); «Менше руху» = fades ≤200 ms only, no camera move, shake, rotation, particles or coins, camera jumps to the arrival cell, the path trace and the dice sum (held 600 ms) stay; «Без анімацій» = final state at once, path trace, dice sum and money amounts stay as static hints; the choice is saved only after the player presses it.
- Code: `events/eventQueue.ts` (`MotionMode = 'normal' | 'fast' | 'off'`), #88 `motion/`.

## Decisions
1. **Type** (прийнято за дорученням Pasha): `MotionMode = 'normal' | 'fast' | 'reduced' | 'none'`; `economy` is an orthogonal flag (`lowPower`), not a mode. The old `off` becomes `none` (rename in one PR, no alias).
2. **Default**: `prefers-reduced-motion: reduce` → `reduced`, otherwise `normal`. A stored explicit choice wins over the system value; no stored value → follow the system live (`matchMedia` change listener).
3. **Storage**: `localStorage` key `rl.motion` on the device (no server field until accounts, #109; then it moves to account settings with the other preferences).
4. **Where it is set**: Settings → «Анімації» and the match menu. UX v2 §4.4 lists «Звичайні / Швидкі / Без анімацій» plus a separate «Reduced motion: як у системі / увімк / вимк» switch; after design audit round 2 the prototype merged them into four modes, so the setting is one list «Як у системі · Звичайні · Швидкі · Менше руху · Без анімацій» (default «Як у системі») and «Режим економії: авто / увімк / вимк» (default «авто») (UX v2 §3 «Що недоступно з гри»: animations are reachable in the match). Labels from texts-v1 (`ui.settings.motion.*`); if a label is missing, the PR adds it to texts-v1.md first with UK/EN from UX v2 §2 and says so in the description.
5. **Economy** (D32): `navigator.getBattery()` level <20% or `saveData`, or the manual switch → 30 fps cap, no idle animations, particle cap 16 (#79 `lowPower`); combines with any mode.
6. **CSS side**: the DOM HUD honours the mode through a `data-motion` attribute on `<html>`; `reduced`/`none` disable every CSS `transform`/`translate` transition and keyframe (opacity only, ≤200 ms).

## Acceptance criteria
- [ ] Unit: mode resolution table (stored × system) and the live system change.
- [ ] `fast`: every duration and pause = table `T.fast` / k 0.4 (test against `timing.ts`).
- [ ] `reduced` and `none`: a Playwright run of one turn records 0 running transform animations on DOM (`document.getAnimations()` filtered by transform keyframes) and 0 position tweens in `motion/` (test hook counts GSAP tweens by property); camera ends on the arrival cell.
- [ ] `none`: the path trace, dice sum and amounts are visible as static hints until the next action.
- [ ] Timers identical across modes: the server timer start for the same journal is unchanged (server not touched; client countdowns read server deadlines).
- [ ] Flashing ≤3 per second in every mode (timer pulse ≤1/s, UX v2 §6.4).
- [ ] Choice persists across reload; the match menu and Settings show the same value.

## Must not change
- Server animation table (D154, D236); turn timers.
- «План» view behaviour (ADR 0007).

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/client test
pnpm --filter @rollisle/client e2e
```

## Risks
- `getBattery` is missing in Safari and Firefox: the manual switch and `saveData` cover them.

## Depends on
#88.
