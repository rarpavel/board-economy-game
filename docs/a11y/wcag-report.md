# WCAG 2.1 AA report (#108)

Evidence for each row of the table in UX spec v2 §7.5. Checked on 28–29.12.2026 on the code of this file's commit, in headless Chromium.

**Result: the gate is not passed yet.** No known failure is open, but 5 of the 20 rows are not closed. Four wait for a person with a real screen reader ([plan-manual-check.md](plan-manual-check.md), Pasha's devices). The fifth, 2.3.1, holds only if a picture that slides is not a flash, which is our reading ([Flashes](#flashes)).

- **pass**: an automated check covers the row and is green.
- **part**: the automated half is green; what is left is named in the row.
- **open**: nobody has checked it yet.

## What runs by itself

| Check | Where | When |
| --- | --- | --- |
| axe-core 4.14, all rules tagged `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, plus three experimental ones with those tags (`css-orientation-lock`, `table-fake-caption`, `td-has-header`); nothing on the page excluded. Not run: the experimental `p-as-heading`, tried on 28.12, named only three values in bold type that are not headings (the room code, the match length, the highest bid); the deprecated `aria-roledescription` and `audio-caption`, which axe leaves out | `packages/client/e2e-scripted/a11y-menus.e2e.ts`, `a11y-match.e2e.ts` | every PR that touches the client or what it renders (job `e2e-scripted`) |
| Contrast of token pairs, group colours of the packs, player colours under colour blindness | `src/ui/contrast.test.ts`, `src/design/contrast-v2.test.ts`, `src/skin/palette.test.ts`, `src/design/cvd.test.ts` | every PR (`pnpm test`) |
| Contrast as drawn: timer seconds, results | `e2e-scripted/rendered-contrast.e2e.ts`, `results-contrast.e2e.ts` | every PR that touches the client |
| Flashes of every board, still and through every event of a match | `packages/client/e2e-bench/flash.e2e.ts` | nightly |
| Keyboard alone, from the hub to the results | `e2e-scripted/keyboard-match.e2e.ts`, `auction-keys.e2e.ts` | the same |

Screens under axe (0 violations):

- Menus at 360×640 in Ukrainian, 844×390 in English, 1440×900 in both: language, age, nick; hub, friends, league, skins, profile, settings, «Як грати», the ways to play, waiting room.
- Match at 360×640 in Ukrainian, 844×390 in English, 1440×900 in Ukrainian: role pick, before the roll, holdings, journal (phones), build basket, trade draft, buy card, auction, debt, match menu, surrender question, results.

This is fewer combinations than the 120 of [spec 108](../specs/108-wcag-gate.md): each layout runs in one language, and the desktop menus in two. The check lives in the existing job `e2e-scripted`, not in a separate `e2e:a11y` job as the spec planned, because the CI queue is already long. Not under axe: the purchase flow, linking an account, an incoming trade, event cards with a choice, quarantine, spectating, the away and rematch screens, and any text size other than 100 %.

What axe cannot say: it reads the DOM, so the board's canvas is outside it (hidden from assistive technology, the «План» layer speaks for it). It left the contrast of about 600 text spots undecided, most of them over gradients; the token tests check both ends of the gradients that carry text, not every spot.

## The table

Paths are from `packages/client`.

| Criterion | Status | Evidence | Left to do |
| --- | --- | --- | --- |
| 1.1.1 Non-text content | part | axe `image-alt`, `button-name`, `svg-img-alt`; «План» names every cell: `src/plan/PlanLayer.test.tsx`, `cellLabel.test.ts` | Listen to «План» on a device: manual steps 1, 6 |
| 1.3.1 Info and relationships | part | axe `list`, `listitem`, `aria-required-children`; landmarks and headings in `src/plan/PlanLayer.test.tsx` | Manual steps 1, 11 |
| 1.3.4 Orientation | pass | axe `css-orientation-lock`; both orientations play, also when the phone turns in a match: `e2e/landscape-layout.e2e.ts`, `e2e/hub-landscape.e2e.ts` | |
| 1.4.1 Use of colour | pass | Each player has a flag shape besides the colour (`src/board/flags.ts`); every pair of player colours keeps ΔE ≥ 20 under three kinds of colour blindness: `src/design/cvd.test.ts` | |
| 1.4.2 Audio control | pass | One switch stops the music: `src/audio/settings.test.ts`, `e2e/sound.e2e.ts` | |
| 1.4.3 Text contrast | pass | axe `color-contrast` where the background is plain; token pairs and gradients: `src/ui/contrast.test.ts`, `src/design/contrast-v2.test.ts`; as drawn: `e2e-scripted/rendered-contrast.e2e.ts`, `results-contrast.e2e.ts` | |
| 1.4.4 Resize text | pass | 200 % at 360×640, nothing clipped: `e2e-scripted/text-large.e2e.ts`, `text-large-phone.e2e.ts`, `results-layouts.e2e.ts` | |
| 1.4.10 Reflow | pass | 320×568 without horizontal scroll: `e2e-scripted/text-large.e2e.ts`, `results-layouts.e2e.ts` | |
| 1.4.11 Non-text contrast | pass | Control borders, timer and focus rings ≥ 3:1: `src/ui/contrast.test.ts`; group colours of the packs: `src/skin/palette.test.ts` | |
| 1.4.13 Content on hover | pass | `e2e/board-hover.e2e.ts` (nightly) | |
| 2.1.1 Keyboard | pass | A match with the keyboard alone: `e2e-scripted/keyboard-match.e2e.ts`, `auction-keys.e2e.ts` | |
| 2.1.4 Character key shortcuts | pass | B and T switch off and are silent in inputs: `src/plan/matchKeys.test.ts` | |
| 2.2.1 Timing adjustable | pass | «Без таймерів»: `e2e-scripted/keyboard-match.e2e.ts`; «Спокійний темп»: `e2e/settings.e2e.ts`; personal ×2 (D209): `e2e/a11y-tempo.e2e.ts`, server `src/timers.a11y.test.ts`, `src/match-room.a11y-tempo.test.ts` | |
| 2.3.1 Three flashes | part | Every board measured frame by frame with the camera still, see [Flashes](#flashes): `e2e-bench/flash.e2e.ts` (nightly), the meter's own test `bench/flashMeter.test.ts` | Confirm our reading of slides with an accepted flash analyser on a recording |
| 2.4.3, 2.4.7 Focus order and visible | pass | Order by Tab: `e2e-scripted/keyboard-match.e2e.ts`; focus on «Твій хід»: `src/plan/matchKeys.test.ts`; the ring's contrast: `src/ui/contrast.test.ts` | |
| 2.5.1 Pointer gestures | pass | «+», «−» and «Центрувати» do what a pinch and a drag do: `e2e/board-buttons-after-drag.e2e.ts` (nightly) | |
| 3.1.1, 3.1.2 Language | pass | axe `html-has-lang`, `html-lang-valid`, `valid-lang`; `lang` follows the chosen language: `e2e-scripted/a11y-menus.e2e.ts` | |
| 3.3.1, 3.3.2 Errors and labels | pass | axe `label`; the reason under the field: `e2e/join-errors.e2e.ts`, `src/onboarding/ageNextWhy.test.tsx`, `e2e/friends.e2e.ts` | |
| 4.1.2 Name, role, value | part | axe `aria-*`, `button-name`, `nested-interactive`, `label-content-name-mismatch` | Manual steps 4, 7, 8, 9 |
| 4.1.3 Status messages | part | Live regions: `src/plan/announce.test.ts`, `e2e/announce.e2e.ts`, `e2e-scripted/screen-reader-buy.e2e.ts` | Manual steps 2, 3, 5, 10 |

## Flashes

The limit of 2.3.1: at most three flashes a second over more than a quarter of any 341 × 256 CSS px. `bench/flashMeter.ts` counts them on every frame. A «change» is half a flash, so six in a second pass. The meter is stricter than the text of the criterion: spots that change within a sixth of a second count together, and a window counts whichever of its spots changed.

Measured on 29.12 at 60 frames a second, camera still, players with vector, oak, ceramic and glass dice:

| What | Board width, CSS px | Most changes a second |
| --- | --- | --- |
| A still board for a minute with its skin's own life («Мерехтливий острів»: dragon; «Далека колонія»: meteors, landing lights, ship; the others have none) | 360, 1560 | 0 |
| Every event of a match with no pause between them, and the finale | 360 to 1816 | 5 |
| The same with «Швидкі» and the ×2 catch-up | 1560 | 6 |
| The same on a 4K monitor without scaling | 3096 | 6 |
| The same with «Менше руху» («Україна», «Далека колонія») | 1560 | 1 |

All rows but the last hold for «Україна», «Острів», «Мерехтливий острів», «Далека колонія» and «Мідна гавань» (measured from its branch before its merge and before the meter also read the last 12 px at the right and bottom edges, which changed no figure of the other four; its still board at 1560 px only). Saturated red never passed 1 change. The nightly job repeats the 1560 px rows of the four skins in main, «Швидкі» on «Україна» only.

Found and fixed (З771, З772):

- Two tumbling dice on a board 1560 px wide made 9 changes. A die is now at most 90 CSS px; boards up to 900 px wide look as before.
- The finale's three rings on a 4K monitor made 8. There it now has two.
- «Почати з ботами» drew the waiting room for a few frames between the menu and the match. It no longer does.

**Slides are counted apart.** When the camera follows a token, light and dark parts of the board pass the same place; with the camera moving, the same meter gives 12 changes at 360 px and 16 at 1560 px, with up to 2 of saturated red. The page recorded from the menu to the results on «Україна» (Chromium's screencast, JPEG, one second before each tap) gives 8 at 360×640 and 844×390 and 9 at 1440×900, all of them during a slide: of the camera, or of a panel closing. We read these as movement, not flashes: nothing on the screen turns light and dark, the picture moves. The criterion does not say so in words, so the row stays «part». «Менше руху» turns the camera's slide off.

Not measured: a real monitor or phone, the ×0.7 pace of others' turns, the badge of a global event, highlights of cells, prices and names over the cells on the bench (they were in the recordings), and menus tapped through faster than a second a screen.

## Screen readers on real devices

Not done. Pasha fills in [plan-manual-check.md](plan-manual-check.md): VoiceOver on macOS and iOS, TalkBack on Android. NVDA with Firefox on Windows, which spec 108 also asks for, has no column there yet and is not done either.

## Found by axe and fixed (28.12, З770)

| Rule | What was wrong | Now |
| --- | --- | --- |
| `label-content-name-mismatch` (2.5.3) | The hub's «Грати», «З друзями» and «Ввести код» had names without their small line | The name is all the words on the button |
| the same | A locked look: «Рівень 8» on the button, «Відкриється на рівні 8» as its name | «На рівні 8» on the button |
| the same | Auction raises: «+4 = 39» was not in the name | «Підняти ставку до 39 · +4 = 39» |
| the same | «Заставити»: the line about the rent and the redemption was not in the name | It is |
| the same | A player's avatar before the role pick: the seat number was not in the name | It is |
| `listitem` (1.3.1) | Match toasts: the live region's role on the list left its items without a list | The live region is around the list |
