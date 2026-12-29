# A skin's own life on the board

What moves on one skin's board only (the sleeping dragon of «Мерехтливий острів»), beside the life every island has
(`../life.ts`). Spec: `docs/product/changes/z610-skin-life.md`. A skin without it needs nothing here.

## Add one

1. Copy `fantasy.ts` to `<pack id>.ts` and export `create(stage)`: build things once, add them to `stage.layer`, move them
   in `step` (called once with 0 ms before the first frame), put the pack's sprites back in `rest`. `kit.ts` has the parts: `Warp` bends a picture (a breathing flank)
   without new art, `stage.rare` gives a scene that comes now and then, `Bob` rocks the ornaments, `glow`, `sparkle`.
2. Add a line to `MODULES` in `index.ts`.
3. Add the id to `SKINS` in `skinLife.test.ts` and `e2e-bench/skin-life.e2e.ts`.
4. Look: `pnpm --filter @rollisle/client dev`, then `/bench/life.html?skin=skin.<id>&seconds=60`.

## Keep to this

- Only transforms, alpha and `Warp.bend` per frame. No Graphics redrawn, no timers, no `Math.random` (use indices).
- The layer is under names, prices, marks, buildings, tokens and dice. Do not draw above it.
- Colours are tokens (`design/tokens.json`, `life-*`, then `pnpm --filter @rollisle/client tokens`).
- Quiet all the time, one noticeable scene at most every 20 s or so, through `stage.rare`: it does not begin while a move plays.
- Sizes that must read on a phone go through `onScreen(css, stage.cssPerPx(), min)`.
- The gull is yours to replace: it does not come while a skin's life runs.
- It is switched off for you in «Менше руху», «Без анімацій», «Економія», on a slow device and under an open window.
