# 103 · Layout: desktop (≥1024×640) with side panel

Issue #103 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
The match screen and the hub look and work as designed on desktop windows from 1024×640 up: player column on the left, board in the middle, a right panel that holds every decision card, so nothing covers the board. First layout of the web polish order desktop → landscape → portrait (D211).

## Context
- Spec §13 «UX» (desktop: click and drag for the roll, Space/Enter/B/T/Esc, visible focus, D30), D173 (desktop from 1024×640, tooltips on hover close with Esc, wheel zoom), D207 (breakpoints: ≥1024 wide and ≥640 high = desktop, also 1024×768), D211 (polish order).
- UX v2 §2 «Розміри і брейкпоінти» (desktop: column of players left, board, panel right; a smaller desktop window switches to the phone layout), «Цілі дотику» (avatar in a column 48 pt), §3 «Екрани хабу на різних розмірах» (hub screens as a 480 pt panel on the right).
- Mockups (design v1, https://claude.ai/artifact/Vq2ErgDcA62nxWVRYERuv5, copy `/mnt/project-files/design-v1/`): D01 game desktop 1440×900, D01s 1024×640, D02 auction, D03 debt, D04 trade, D05 build; DH1–DH3 hub desktop and tablet. Design audit Z13 (decision cards over the board on desktop → right panel).
- docs/design/missing-screens.md D14 (desktop: role pick, events, «Затримка», results have no artboard).
- Code: `packages/client/src/app/App.tsx`, `match/*` (ActionBar, AuctionCard, CardPanel, TradePanel, ManagePanel, PlayerPanel, ClockBar, Results), `board/BoardCanvas.tsx`, `board/pixiApp.ts`, `plan/`; #92 UI kit in `src/ui/` and its 6 screen PRs; #93 hub.

## Decisions
1. **One layout hook** (прийнято за дорученням Pasha): `packages/client/src/layout/layoutClass.ts` exports a pure `layoutClass({ width, height }): 'phonePortrait' | 'phoneLandscape' | 'tablet' | 'desktop'` with the D207 rules in one place: desktop when `width ≥ 1024 && height ≥ 640`; tablet when `768 ≤ width < 1024` or (`width ≥ 1024 && height < 640` and `height ≥ 500`); phone otherwise, landscape when `height < 500` and `width > height`. A React hook `useLayoutClass()` reads `visualViewport` (fallback `innerWidth/innerHeight`) with a resize listener throttled to one animation frame. Units are CSS px (= pt on the web). #104 and #105 reuse it; no screen reads the window size itself.
2. **Grid**: CSS grid `players 240px | board 1fr | panel clamp(360px, 28vw, 440px)`; at 1024 px the player column shrinks to 200 px (avatar 48 pt, nick ≤16 chars truncated with a tooltip, cash, «Запас» number). Clock bar spans the board column top. The board canvas resizes to its cell (#79 `BoardScene.resize`), never under the panel.
3. **Right panel = decision surface** (Z13): the current decision card (buy, auction, «Торги на площі», event choice, debt, trade, build basket, role pick, jail, fair) renders in the panel, top-aligned, with the main button at the panel bottom; the card queue (Q01) stacks under it. When no decision is open, the panel shows the journal and quick phrases (#101). Nothing is drawn over the board except toasts in its top edge and the magnifier (M15).
4. **Zoom controls**: three labelled buttons at the board's bottom-right: «+», «−», «Центрувати» (UX v2 §2 «Фокус і введення»: pinch alternative; labels visible, not icons only). Wheel zooms (D173); `Ctrl/Cmd` + wheel is left to the browser. Keyboard: `+`/`-` by `code` (Equal, Minus), disabled with the other single-key shortcuts.
5. **Missing desktop states** (D14 of missing-screens) **(прийнято за дорученням Pasha)**: role pick, event cards, «Затримка», results are composed from the #92 components in the same right-panel pattern as D02–D05; results take the board column (board dimmed) with the panel showing rematch. No new visual patterns; the PR lists which states had no artboard.
6. **Hub on desktop** (UX v2 §3): hub screens (Друзі, Скіни, Профіль, Налаштування) open as a 480 px panel on the right over the hub scene; Esc closes it and returns focus to the hub icon. Stage C screens that exist (Налаштування, «Грати» sheet) adopt the panel now; #116 adds the rest in the same container.
7. **Mouse**: roll by click on «Кинути» or drag of the dice (D30); hover tooltips on cells and avatars, dismissible by Esc and persistent while the pointer is over them (WCAG 1.4.13). Click on a board cell opens its card directly (no magnifier on desktop: cells are ≥44 px at 1024×640 in the overview, measured in the test).

## Acceptance criteria
- [ ] `layoutClass` unit tests: 1024×640, 1024×768, 1440×900, 1920×1080 → desktop; 1023×768 and 1024×600 → tablet; 1000×480 → phoneLandscape; 360×640, 390×844 → phonePortrait; 800×1280 → tablet.
- [ ] At 1024×640 and 1440×900 every decision card of D01–D05 and decision 5 renders in the right panel; a Playwright assertion checks that the card's bounding box does not intersect the board canvas box.
- [ ] «+», «−», «Центрувати» have visible text labels and accessible names; wheel zoom works; all controls ≥44×44.
- [ ] Hub screens open as a 480 px right panel at ≥768 px; Esc closes it and focus returns to the opener.
- [ ] Playwright screenshots (deviceScaleFactor 1) at 1024×640, 1024×768 and 1440×900 for: idle turn, buy, auction, trade, build, debt, role pick, event card, results, hub with Settings panel; saved as test artifacts and compared with a threshold against committed baselines added in this PR.
- [ ] No horizontal scroll at any desktop size from 1024×640 to 2560×1440 (test at 4 sizes).
- [ ] Phone portrait e2e of stages A–C still pass unchanged.

## Must not change
- Engine, protocol, server; motion timings (#88); portrait layout behaviour (only shared components may get layout props).

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/client test
pnpm --filter @rollisle/client e2e
```

## Risks
- Screenshot baselines drift with fonts across OS: generate them in the CI container only (Chromium from the image) and keep the threshold at the #92 value.
- PixiJS canvas resize on every panel change costs frames: resize on `ResizeObserver` debounced to one frame, not per React render.

## Depends on
#92 (UI kit and portrait screens), #93 (hub), #102 (Gate C).
