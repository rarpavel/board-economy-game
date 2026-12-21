# 104 · Layout: phone landscape

Issue #104 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal

A phone held sideways (height < 500) gets a complete match layout: compact avatar row, board, a collapsible right panel, the main button bottom-right, a mirrored variant, and safe areas respected, for every match state, not only L01/L02.

## Context

- Spec §13 (landscape: safe-area, «дзеркальний layout», D30), D173 (landscape with a compact avatar row), D207, D211 (second in the polish order).
- UX v2 §2 table «Телефон landscape» (height < 500 pt: compact avatar row, board, right panel collapses, button bottom-right, mirrored variant), «Цілі дотику».
- Mockups L01 (game landscape) and L02 (landscape buy); docs/design/missing-screens.md D15 (all other states and the mirrored variant have no artboard). Design audit D2 (`/mnt/project-files/audit-design/2/findings.md`, landscape rows).
- Code: #103 `layout/layoutClass.ts` (`phoneLandscape`), `match/*`, #92 UI kit, #88 motion (camera framing).

## Decisions

1. **Structure** (from L01/L02): top: compact avatar row 40 pt high (avatar 36 pt visual / 44 pt hit area, cash; nick only in the tooltip and for the screen reader, as UX v2 §2 «при 150%+»); centre: board fills the remaining height; right: panel 300–340 px that holds the current decision card and collapses to a 56 px rail with icons «Журнал», «Обмін», «План», «?» when no decision is open; bottom-right: main button 64 pt high, ≥200 px wide.
2. **Mirrored variant** (D30) **(прийнято за дорученням Pasha)**: Settings → Доступність → «Дзеркальний landscape» (default off) swaps panel and main button to the left. The same switch drives the left-hand mode of #107 in portrait, so there is one setting «Для лівої руки» shown in both orientations. Stored on the device and on the account when #109 lands.
3. **Safe areas**: `env(safe-area-inset-*)` on all four sides; the notch side gets the board margin, never a control. The panel and the main button stay outside the system gesture zones (D168 rule for the sheet handle applies to the button).
4. **Timer and clock**: own step ring around the main button and around the own avatar (UX v2 §6.4); clock «23:10 / 40:00» at the left end of the avatar row; «Запас» by tap on the own avatar (D207 portrait budget rule reused).
5. **Trade, «План», help**: trade (T01–T03, M06) opens in the panel, widened to 60% of the screen; «План» replaces the board area with the list (same DOM layer, #106); «?» opens the glossary as a panel.
6. **Missing states** (D15 of missing-screens) are composed from the #92 components in the panel pattern; the PR lists them. Rotation mid-match keeps the open card and its focus.

7. **UI redesign M4a (21.12.2026, plan «Глина і мед 2.0», рішення ліда; прийнято за дорученням Pasha) supersedes decision 1's geometry**: the landscape is the phone's 100dvh match frame of M1 laid sideways. The avatars are a compact column (rail) on the left instead of a row: avatar and cash per player, nick and role for the screen reader and in the opened card. The clock, the place and «☰» are a row over the board beside the rail. The island fills the screen and the camera fits it between the rail, the row and the right column (320–380 px): dock slots on top, the card slot, the hero button at the bottom. The column does not collapse to a rail; the sheet opens over it under the slots. «Для лівої руки» swaps the column and the rail. D173's «компактний рядок аватарів» is kept in substance (compact avatars, nick hidden); only its direction changes. Decisions 2–6 stand.

## Acceptance criteria

- [ ] Playwright with phone landscape viewports 640×360, 740×360, 844×390 (iPhone 13 landscape), 915×412: idle, buy, auction, trade, build, debt, event, role pick, results, «План»; the decision card never intersects the board box; screenshots compared with baselines added here.
- [ ] Mirrored variant: the same set with «Для лівої руки» on; panel and main button on the left.
- [ ] Safe area: with a simulated inset (CSS `env` override in the test page) no control is inside the inset.
- [ ] Rotating portrait ↔ landscape while a buy card is open keeps the card, the focus and the timer.
- [ ] Touch targets ≥44×44 and ≥8 pt apart in every captured state (geometry check script of #92 reused).
- [ ] Desktop (#103) and portrait e2e still pass.

## Must not change

- Engine, protocol, server; motion timings; desktop layout of #103.

## How to verify

```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/client test
pnpm --filter @rollisle/client e2e
```

## Risks

- 360 px height leaves ~280 px for the board after the avatar row and insets; if cells get below the magnifier threshold, the magnifier (M15) applies as in portrait. Measured in the test at 640×360.

## Depends on

#103.
