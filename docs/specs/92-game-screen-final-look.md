# 92 · Game screen in final look (portrait 360×640 base)

Issue #92 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
Every in-match state of the grey client is rebuilt to the final design v1 (design system tokens and components, Ukrainian skin, diorama) on the portrait base 360×640, and still works at 360×560. Behaviour, timers and copy stay as in stage A/B; only the look and layout change.

## Context
- Design: system https://claude.ai/artifact/DogUm4gciDv5NZgayfMRyV (tokens, 9 components, brand book); screens https://claude.ai/artifact/Vq2ErgDcA62nxWVRYERuv5 (design v1 final after 3 audit rounds, 78 artboards). In-match artboards: M03/M03s roll, M04/M04s/M04t buy, M05/M05b/M05s auction, M06/M06b/M06s incoming trade, M07 build basket, M08/M08s debt, M09 others' turn, M12 «План», M13/M13b/M13c connection, M15 magnifier, E01–E05 events, T01–T03 outgoing trade, S01–S02 «Торги на площі», K01–K04 end of match, Q01 card queue, X01–X03 rare states, TM1–TM5 time states.
- Design audit fixes to keep (`/mnt/project-files/audit-design/consolidated.md`): Z1 decision card over the bottom of the board (panel with shadow), sheet collapsed to a 44 pt row, selected cell in the top visible part; Z12 sheet handle is a button with `aria-expanded`, 3 tab buttons 44 pt, `safe-area-inset-bottom`; Z15 island centre is the fair square, dice only in the screen layer during a roll; Z18 board hierarchy (thin group frames, 14% group tint, labels only on zoom or desktop ≥700 px, tokens ×1.5 with white halo, mortgage hatch).
- Spec §13 (layout table, interaction rules D2, D14, D16, D29, D30, D130 card queue, D169 magnifier, D170 owner = colour + flag shape + pattern, D172 text rules, D207 budgets: <768 phone, portrait budget 360×560), §14.
- UX v2 §2 (sizes, touch targets ≥44, contrast ≥4.5:1 text and 3:1 graphics, focus ring), §6.4–6.12.
- docs/design/missing-screens.md: C23 loading screen belongs here; stage A «лише сіре» states (40) get their final look here or in #93.
- Code: `packages/client/src/match/*` (ActionBar, AuctionCard, TradePanel, CardPanel, ManagePanel, PlayerPanel, TimerRing, ClockBar, Results, toasts), `screens/MatchScreen.tsx`, `design/tokens.*`, `board/*`, `plan/*`.

## Decisions
1. **Components first** (прийнято за дорученням Pasha): build the 9 design-system components as React components in `packages/client/src/ui/` (button primary/secondary/text, decision card, chip, avatar with timer ring and frame ring (D182), sheet, toast/banner, list row, stepper «−/+», badge) with Storybook-free visual tests: one Playwright page `ui-kit.html` renders every variant, screenshots compared with a threshold. Screens then compose them; no screen-local styling beyond layout.
2. **Missing mockups** for any in-match state not in the 78 artboards (stage A «лише сіре» rows of missing-screens.md) are composed from the same components and the nearest artboard's pattern; the PR lists which states had no artboard. No new visual patterns.
3. **Breakpoint scope**: this issue = portrait phone (<768). Desktop (#103), phone landscape (#104), tablet polish (#105) are stage D; this PR must not break them (the current desktop layout keeps working, even if not final).
4. **Loading screen (C23)**: brand mark + progress of the first-frame load (#79) + the tip line from texts-v1 if present; shown until the board's first frame.
5. **Copy** only from texts-v1/i18n; skin names from the pack (#84). A string seen in a mockup but missing in texts-v1 is added to texts-v1.md first (UK + EN) and named in the PR description.
6. **Split into PRs** (each ≤30 min review): (a) UI kit components; (b) HUD: avatar row, clock, capital bar, sheet, main button area; (c) decision cards: buy, auction, «Торги на площі», event cards and choices, jail, fair; (d) trade and build basket; (e) debt, bankruptcy, surrender/leave, last round, results K01–K04; (f) connection, pause, rare states X01–X03, loading. One issue, several PRs referencing it.

## Acceptance criteria
- [ ] Every in-match state of UX v2 §6.4–6.12 renders with design-system components; no hex/rgb outside `src/design` (existing tokens test).
- [ ] Playwright screenshots at 360×640 and 360×560 for: roll, buy, auction, incoming trade, build, debt, others' turn, event card, card queue with 3 cards, last round, results; attached to each PR and stored as visual baselines (threshold 0.2%).
- [ ] Board visible area at 360×560 with a decision card open: the landing cell stays in the visible part (Z1), checked by a test that reads the cell's screen rect.
- [ ] Touch targets ≥44×44 on every interactive element at 360×640 (axe-style custom check over the DOM).
- [ ] Contrast: text ≥4.5:1, graphics ≥3:1 using tokens (existing token contrast test extended to component states: disabled, pressed, focus).
- [ ] Owner shown by colour + flag shape + pattern in the diorama and the Plan (D170); level by height + dots + star on 3.
- [ ] Card queue order debt > auction > card choice > incoming trade > hint with mini-timers (D130, UX v2 §6.12); screen reader announcement «Ще 2 картки: …».
- [ ] All stage A/B e2e tests pass unchanged (selectors by role/name, not by class).
- [ ] Loading screen shows until the first board frame; first-frame budget still ≤5 MB.

## Must not change
- Server, protocol, engine; timers and their values.
- Interaction rules of spec §13 (500 ms button lock D2, «Купити» only after the card arrives, financial actions never in the same spot twice in a row).

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/client test
pnpm --filter @rollisle/client e2e
```

## Risks
- Visual baselines are flaky across font rendering: run screenshots in the CI Docker image only, fonts bundled (Manrope, Unbounded already dependencies).
- Size: the split in decision 6 is mandatory.

## Depends on
#84 (skin texts), #88 (motion module), #79 (diorama). Followed by #93, #101.
