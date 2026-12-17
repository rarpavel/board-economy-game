# 107 · Accessibility extras: 200% text, 320 px, left-hand mode, dark theme

Issue #107 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
Close the design-audit backlog items for accessibility: text scale up to 200% and a 320 px wide viewport without losing content (WCAG 1.4.4, 1.4.10), a left-hand mode in portrait, and a recorded decision on the dark theme.

## Context
- Design audit D2 (`/mnt/project-files/audit-design/2/findings.md`): M9 (no mockups for 200% text and 320 px), M6 (menu, «План», help only at the top; «Обмін», «Пас» only on the right; no left-hand mode in portrait), L5 (one light theme).
- Spec §13 «Доступність» (text scale), D172 (200% with wrapping; at 150%+ the avatar row shows only avatar and cash; cards full width; the sheet never hides the main button), D173 (**dark theme after MVP**), D30 (mirrored landscape).
- UX v2 §2 «Текст» and «Цілі дотику», §4.4 Settings «Розмір тексту 100–200% (крок 10%, з системним масштабом)», §7.5 rows 1.4.4 and 1.4.10 (no horizontal scroll at 320 CSS px except the «План» field, a 2D exception).
- missing-screens.md D17 (200% and 320 px), D18 (left-hand mode).
- Code: `packages/client/src/design/tokens.*` (type scale), #92 UI kit, #103 `layoutClass`, #104 «Для лівої руки» setting.

## Decisions
1. **Text scale** (прийнято за дорученням Pasha): one CSS variable `--text-scale` (1.0–2.0, step 0.1) multiplies the root font size; all UI type uses `rem` (a lint/test check forbids `px` font sizes in `src/ui` and `src/screens`). The Settings slider (with «−»/«+» buttons) sets it; the browser/system zoom multiplies on top. The canvas board does not scale its labels with it; the «План» layer and all DOM text do.
2. **150%+ rules** (D172): avatar row = avatar + cash; decision cards full width; button pairs stack vertically with the D2 spacing; the sheet never hides the main button. Implemented as a `data-text-large` attribute on the root when scale ≥1.5.
3. **320 px**: every screen works at 320×568 with scale 1.0 and at 360×640 with scale 2.0 without horizontal scroll (except the «План» field, a 2D exception per UX v2 §7.5). The board in portrait at 320 px uses the magnifier (M15) for every cell.
4. **Left-hand mode** (M6): the #104 setting «Для лівої руки» also flips portrait: menu, «План», «?» move to the bottom-left cluster; «Обмін», «Пас» and the auction controls move to the left; financial-pair spacing rules stay (D2). Implementation = a root class that mirrors the layout grids; no duplicated components.
5. **Dark theme** (L5) **(прийнято за дорученням Pasha)**: deferred, per spec D173 «темна тема після MVP». This issue records it in `docs/design/missing-screens.md` (D-row note) and keeps the tokens ready: every colour already comes from `tokens.json` (the no-raw-colours test exists), so a second theme is a token file later. No dark mockups now.
6. **Mockups**: no new artboards (прийнято за дорученням Pasha); Playwright screenshots of the states below become the reference, reviewed in the PR (D17, D18 of missing-screens are marked done by this PR).

## Acceptance criteria
- [ ] Settings slider 100–200% in 10% steps with «−»/«+», persisted on the device (and on the account after #109); screen reader reads «Розмір тексту, 150%».
- [ ] Test: no `px` font sizes in `src/ui`, `src/screens`, `src/match`.
- [ ] Playwright at 360×640 with scale 2.0 and at 320×568 with scale 1.0 for hub, «Грати» sheet, Settings, waiting room, role pick, buy, auction, trade, debt, results: `document.scrollingElement.scrollWidth ≤ clientWidth` (no horizontal scroll), no text clipped (`scrollHeight ≤ clientHeight` on every button and card title), main button visible.
- [ ] Left-hand mode screenshots at 360×640 for idle, buy, auction, trade; touch-target geometry check passes.
- [ ] `docs/design/missing-screens.md`: D17, D18 marked done with the screenshot paths; dark theme row notes «after MVP (D173)».

## Must not change
- Engine, protocol, server; colour tokens and their contrast checks; layouts of #103–#105 except the left-hand class.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/client test
pnpm --filter @rollisle/client e2e
```

## Risks
- Long EN strings at 200% (#118 lands later) can overflow: #118 reruns the same 200% check with EN.

## Depends on
#105, #104 (shared «Для лівої руки» setting).
