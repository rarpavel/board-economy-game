# 105 · Layout: portrait polish incl. tablet 768–1023

Issue #105 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
Last step of the polish order: portrait phone details the audits asked for (sheet button with `aria-expanded`, three 44 pt tabs, safe areas, the 360×560 budget) and a real tablet layout for 768–1023, in game and in the hub. 360×640 stays a «works» requirement (D211).

## Context
- Spec D168 (web base 360×640, sheet handle outside gesture zones), D207 (portrait 360×560 visible-area budget: avatar row 56 pt with nick ≤10 chars and cash, «Запас» on tap, board ≥300 pt, action sheet 2 rows, buttons in a column at 200% text), D211.
- UX v2 §2 (breakpoints; tablet ≥768: landscape layout; in portrait on a tablet the same layout with the board on top 🔵), §3 «Екрани хабу на різних розмірах» (tablet: 480 pt panel on the right), design audit Z1, Z12 (sheet and tabs), mockups M01–M15 (portrait), DH3 (hub tablet), missing-screens D16 (tablet in game, no artboard).
- Code: #103 `layoutClass` (`tablet`, `phonePortrait`), #92 portrait screens, `match/*`.

## Decisions
1. **Sheet**: the action sheet has a visible handle button (44 pt high, `aria-expanded`, `aria-controls`, accessible name «Дії» / texts-v1 key) ≥24 pt below the main button and above `safe-area-inset-bottom` (D15, D168); three tabs inside the expanded sheet («Моє майно», «Обмін», «Журнал») as a `tablist` with 44 pt tabs and arrow-key navigation.
2. **360×560 budget** (D207): avatar row 56 pt, board ≥300 pt, sheet collapsed to 2 rows; at text scale ≥150% the avatar row shows avatar and cash only (UX v2 §2 «Текст») and decision buttons stack in a column. A geometry test asserts the board height ≥300 at 360×560 in every main state.
3. **Tablet in game** (D16 of missing-screens) **(прийнято за дорученням Pasha)**: 768–1023 wide uses the desktop structure of #103 with narrower columns (players 168 px with 48 pt avatars, panel 320 px) in landscape orientation; in portrait orientation on a tablet the board goes on top at full width and the decision panel sits under it at full width (UX v2 §2 🔵), with the avatar row above the board as on phones. No new components.
4. **Tablet hub** (DH3): hub screens open as a 480 px right panel, same container as #103 decision 6.
5. **Left-hand mode** in portrait is #107; this issue keeps the sheet and main button positions symmetric-ready (no hard-coded `right:`), so #107 only flips a class.

## Acceptance criteria
- [ ] Sheet handle: `aria-expanded` toggles, accessible name from texts-v1, 44 pt high, ≥24 pt below the main button, above the safe-area inset (tests with a simulated inset).
- [ ] Tabs: `role="tablist"`, each tab ≥44 pt high, arrow keys move between tabs, Enter/Space selects.
- [ ] 360×560 and 360×640: board ≥300 pt in idle, buy, auction, trade, build, debt states; no control overlaps another; at text scale 150% and 200% buttons stack and nothing is cut (Playwright with root font-size override).
- [ ] Tablet 768×1024 (portrait) and 1023×768 (landscape): screenshots of the same states and the hub panel, compared with baselines added here; decision card never intersects the board.
- [ ] Desktop (#103) and landscape (#104) e2e still pass.

## Must not change
- Engine, protocol, server; layouts of #103/#104 except shared tokens.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/client test
pnpm --filter @rollisle/client e2e
```

## Risks
- Real devices differ from emulation (browser chrome eats height on iOS Safari): the visible-area numbers use `visualViewport.height`; device check rides on #139's devices.

## Depends on
#104.
