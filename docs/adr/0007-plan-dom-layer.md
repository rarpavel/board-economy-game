# ADR 0007: «План» as a DOM layer next to the PixiJS canvas

- Status: Accepted 17.12.2026 (spike #10, MVP step 1, D189). Real VoiceOver and TalkBack check pending in #139.
- Spec: docs/product/spec.md §16в step 1 (D189), D209, D224; docs/product/ux-spec-v2.md §7.1–7.3; docs/product/texts-v1.md §7.

## Question
Does a DOM mirror of the board next to the PixiJS canvas give correct focus order, screen reader output and keyboard control?

**Answer: yes.** Everything checked from the cloud passes after the fixes below. The one open row is real screen readers on devices (#139, needs the devices from #7); nothing found so far points to a "no".

## Decision
The board is drawn by PixiJS on a canvas wrapped in `aria-hidden="true"`. All state and control for screen reader and keyboard users lives in a sibling DOM layer, always mounted, in any animation mode (ux-spec-v2 §7).

| Part | How |
| --- | --- |
| Landmarks | `<section aria-labelledby>` with a visible `<h2>` per part of ux-spec-v2 §7.1, in focus order. The spike has Дії, Поле, Журнал; Стан партії, Гравці and Моє майно follow the same pattern in #106 |
| Cells | `<ol>` of 32 native `<button>`s named by `cellA11yLabel` (texts-v1 §7 template, UK and EN) |
| Field keyboard | One Tab stop (roving `tabindex`); Arrow keys, Home, End move between cells and wrap around the board |
| Activation | Native buttons: Enter and Space activate the control under focus. Enter on no control, or on a disabled one, runs the primary action (D209) |
| Disabled actions | `aria-disabled="true"`, never `disabled`, so focus never falls to `<body>` mid-turn |
| Updates | Nodes are updated in place (text, attributes) and moved only when order changes |
| Live regions | One `polite` and one `assertive` region mounted before the first message; each message is a new child node (last 3 kept), so a repeated phrase is announced again |
| Cell card | `<dialog>.showModal()`: focus moves into the card, Esc closes it, focus returns to the cell (ux-spec-v2 §7.3) |
| Sighted keyboard users | Focus on a cell is mirrored onto the canvas as a highlight (`onCellFocus`) |
| PixiJS accessibility | PixiJS `AccessibilitySystem` is removed (F2) |

Code: `packages/client/src/plan/` (`cellLabel.ts`, `planLayer.ts`, tests), demo `packages/client/spikes/plan-dom/`.

## Results

| Check | Method | Result |
| --- | --- | --- |
| 32 cells with the texts-v1 §7 template | Vitest: every example of texts-v1 §7, UK and EN | Pass |
| Canvas not exposed | Chromium accessibility tree (Playwright `ariaSnapshot`), virtual screen reader | Pass: no canvas or image node |
| Landmarks, headings, cell names spoken | `@guidepup/virtual-screen-reader` in Vitest | Pass: "region, Дії", "heading, Дії, level 2", "button, 0. Клітинка 0" |
| Live region announces a move; repeated "Твій хід" announced twice | Virtual screen reader; Chromium DOM | Pass |
| Tab order | Playwright, real Chromium keyboard | Pass: Кинути → Завершити хід → one cell → out of the page |
| Arrows, Home, End, wrap | Vitest, Playwright | Pass |
| Enter and Space on a cell open its card; Esc returns focus to the cell | Playwright | Pass |
| Enter on `<body>` runs the primary action (D209) | Vitest, Playwright | Pass |
| No stray PixiJS button on phones | Playwright emulation of iPhone 13 and Pixel 7 | Pass after F2 (fails with `?pixiA11y=1`) |
| Real screen readers | VoiceOver macOS and iOS, TalkBack Android | **Pending #139** (no devices in the cloud agent) |

Playwright rows are reproducible with `packages/client/spikes/plan-dom/check.cjs` (see How to reproduce); it prints the results as JSON and saves screenshots next to the build.

## Findings
- **F1 Focus lost on re-render.** Re-appending the action buttons on every state change dropped focus to `<body>` (seen after the bot's turn). Fixed: move nodes only when the order changes; covered by a test. #106 (React) must keep stable `key`s for the same reason.
- **F2 PixiJS adds its own accessibility UI.** PixiJS 8.23 `AccessibilitySystem` appends a focusable red `<button title="select to enable accessibility for this content">` to `<body>` on phones and tablets, and builds its own overlay on Tab for containers marked accessible. Both would compete with «План». It must be removed, and `extensions.remove(AccessibilitySystem)` alone is a no-op before `app.init()`: the system is registered by a lazy `import('pixi.js/browser')` inside `init`, and the renderer modules that hold the system lists are also loaded lazily. Working recipe: `import 'pixi.js/browser'`, import `WebGLRenderer`, `WebGPURenderer`, `CanvasRenderer`, then `extensions.remove(AccessibilitySystem)`; assert `!('accessibility' in app.renderer)` after `init`.
- **F3 Enter rule (open for #106).** D209 "Enter = main action, Space = control under focus" and ux-spec-v2 §7.1 "Enter on a cell opens its card" (§7.3: "Space, Enter: main action or the control under focus") conflict if read literally. The spike uses the reading that satisfies both §7.1 and WCAG 2.1.1: Enter keeps native behaviour on an enabled control and runs the main action elsewhere, including on a disabled control; never while a modal card is open. This is a UX keyboard detail, not a game rule; #106 confirms or changes it.
- **F4 `disabled` vs `aria-disabled`.** A natively disabled focused button loses focus. Use `aria-disabled`; screen readers still say "disabled".
- **F5 Double numbering.** Screen readers read the list position ("1 of 32") and the cell index from the template ("0. Роздоріжжя"). The texts-v1 §7 template stays as is (index matches the board); #106 decides whether to drop list semantics for the field.
- **F6 Section titles.** A CSS `::before` title was read twice (region name + text). Use a visible `<h2>` and `aria-labelledby`; headings also give VoiceOver rotor navigation.
- **F7 Live region text stays in the reading order.** The last three messages can be reached by swiping. Acceptable; #106 may place the regions after the journal.
- **F8 Focus at turn start.** Focus stays where the player left it (often the now-disabled «Завершити хід»), as ux-spec-v2 §7.3 says only decision cards take focus. F3 makes Enter still roll. Whether «Твій хід» should move focus to the main action is open for #106.

## Consequences
- #106 builds the full layer on `cellA11yLabel` and the patterns above; amounts go through the locale formatter (the spike prints plain integers).
- Any PixiJS setup must apply F2; the diorama never gets accessible containers.
- Dependencies added to `@rollisle/client`: `pixi.js` 8.23.0 (exact pin and device result stay with spike #8 in [0001](0001-stack.md)); dev only: `vite` 8.4.4 (already in the lockfile through Vitest), `jsdom` 31.3.0 and `@guidepup/virtual-screen-reader` 0.33.0 (MIT) for screen reader unit tests.

## How to reproduce
- `pnpm --filter @rollisle/client test`
- `pnpm --filter @rollisle/client spike:plan` and open the printed URL (LAN URL for phones). `?pixiA11y=1` keeps PixiJS accessibility to see F2.
- `pnpm --filter @rollisle/client spike:plan:build`, then `NODE_PATH=$(npm root -g) node packages/client/spikes/plan-dom/check.cjs packages/client/dist/spike-plan` (uses the globally installed Playwright, not a project dependency).
- Demo journal lines are placeholders, not texts-v1 copy.
