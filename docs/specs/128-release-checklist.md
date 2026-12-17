# 128 · Release checklist: error budget 2 weeks, browsers, minimum device

Issue #128 (stage E, gate). Spec status: agent-ready, 17.12.2026; the device rows need Pasha's devices from #7 and the two measured weeks need live players (#125). **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
One checklist in the repo decides «ready for public web»: every row has evidence. Its three own measures are defined here and made measurable: the error budget met two calendar weeks in a row, the supported browsers pass, the minimum device passes. The beta product numbers of the MVP plan stage E are read from analytics.

## Context
- Spec §16в step 8 (D213: «Чек-лист релізу: бюджет помилок, load-тест, браузери, мінімальний пристрій»), §12 «Аналітика» (D187 targets), §16 «Експлуатація» (D212 auto/manual), D168 (mobile web: base 360×640, iOS web push only for the installed PWA), D131 (messenger in-app browsers), D189 (spike targets), D217 (iPhone onboarding says «Твій хід» needs the PWA).
- MVP plan stage E «Готово, коли»: error budget met 2 weeks in a row; supported browsers and minimum device pass; beta: first match finished ≥ 60%, median match 35–60 min.
- docs/product/motion-engine-requirements.md «Перевірка» (≥ 55 fps, p95 frame ≤ 20 ms, 0 frames > 50 ms on a real weak Android).
- Specs: #74 (metrics, Sentry, alerts), #76/#127 (capacity), #79 (5 MB budget script, bench page, `lowPower`), #100 (`metrics` script, D187 views), #108 (WCAG report), #75 (restore test), #73 (cost alerts), #122 (retention), #94 (in-app browser), #120 (web push).
- Issue #7: the Android model, Android version, RAM, Chrome version and the iPhone model and iOS version used for the spikes are the release minimum.

## Decisions
1. **Error budget** (прийнято за дорученням Pasha). SLOs per calendar week (Monday–Sunday, Europe/Kyiv), on production with real players:
   | SLI | Source | Week passes when |
   | --- | --- | --- |
   | Lost matches | `matches_finished_total{how="abandoned"}` ÷ matches started (#74) | ≤ 0.5% |
   | Availability | Sentry uptime monitor on `/healthz` (#74) | ≥ 99.5% (≤ 50 min down) |
   | Action latency | `action_latency_seconds` p95 over the week | ≤ 100 ms, and the «Slow actions» alert fired ≤ 1 time |
   | Client crashes | Sentry events from the React error boundary ÷ matches started | ≤ 1 per 100 matches |
   Budget met «2 weeks in a row» = two consecutive full weeks pass every row. A planned drain deploy (#72) does not count as downtime; a restart that loses matches does.
2. **SLO report** (auto, D212): `pnpm --filter @rollisle/server slo-report --weeks 2` reads Fly's managed Prometheus (query API; check current Fly docs for the URL and token scope) and the Sentry API, prints the table above per week with pass/fail. `.github/workflows/slo-weekly.yml` runs it every Monday 07:00 UTC and updates one GitHub issue «Error budget: week N» with label `ops:report`; secrets `FLY_METRICS_TOKEN`, `SENTRY_READ_TOKEN` (read-only; added by Pasha). The math is a pure module with table tests.
3. **Supported browsers** (прийнято за дорученням Pasha): the last 2 major versions of Chrome, Edge, Firefox and Safari on desktop; Chrome and Samsung Internet (last 2) on Android 10+; Safari on iOS/iPadOS 16.4+ (first version with Web Push for home-screen web apps and the Screen Wake Lock API, D168, D189). Messenger in-app browsers are «best effort» with the «Відкрити в браузері» path (D131). Encoded once as a `browserslist` entry in `packages/client/package.json`; the build targets it. An older browser keeps working where it can and sees a dismissible banner: the copy is added to texts-v1.md (UK + EN) in this PR as a draft 🔵, as #174 did for reject toasts.
4. **Browser pass** (auto): Playwright projects `chromium`, `firefox`, `webkit` plus emulated `Pixel 7` and `iPhone 13` run the release smoke: onboarding → «Перша гра» with bots to the end → hub → room by code with a second context → 3 rounds → leave. Nightly on main and on the release branch. Real-device rows of the checklist: the #7 Android in Chrome and the #7 iPhone in Safari and as an installed PWA (push arrives, Wake Lock holds).
5. **Minimum device pass** (manual on the #7 devices, recorded in the checklist): with the full Ukrainian skin (not only the stage B slice) and the neutral skin:
   - bench page of #79 and a real 4-player bot match: ≥ 55 fps, p95 frame ≤ 20 ms, 0 frames > 50 ms (motion requirements), in `normal` animation mode;
   - first board frame ≤ 8 s cold and ≤ 2 s warm on Chrome DevTools «Fast 4G» throttling (the 5 MB budget of #79 still holds in CI);
   - a full 40-min match without a crash, WebGL context loss recovered if it happens, JS heap at the end ≤ 1.5 × heap at minute 5;
   - 360×640 portrait: every screen of UX v2 fits without horizontal scroll (D168, D207).
6. **Checklist file**: `docs/release/checklist.md`, one row per item, each with owner (agent / Pasha), auto or manual (D212), evidence link and date:
   error budget (decision 1, two weekly issues) · load test at the target (#127) · browsers (decision 4 run link + real devices) · minimum device (decision 5) · WCAG report passed (#108) · restore test passed within the last 30 days (#75) · cost alerts live (#73) · Sentry alerts and uptime monitor live (#74) · retention runner on (#122) · ToS, privacy policy and DPIA published, lawyer answers recorded (#123) · domain and handles (#124) · `SHOP_ENABLED` false unless #129 is done · beta product numbers (decision 7) · beta findings triaged (#126).
7. **Beta product numbers**: from `pnpm --filter @rollisle/server metrics` (#100) over the beta weeks: first match finished ≥ 60% and median match 35–60 min (D187; «among consenting players»). If either misses, the gate fails and the result goes to Pasha with the numbers: changing the core (pace, bots, entry) is a product decision, not a fix here.
8. **Gate**: #128 closes only when every row is «pass» with evidence; no row is waived by an agent.

## Implementation notes (17.12, client PR)
- Decision 3: one list of floors in `packages/client/src/app/browser-support.ts` feeds both `build.target` and the banner (Vite's «baseline widely available»: Chrome/Edge 111, Firefox 114, Safari/iOS 16.4, Samsung Internet 22). «Last 2 versions» moves monthly, so the banner shows below the build floor, where the game may really break, not below «last 2»; the `browserslist` entry documents the support promise.
- Decision 4: «Перша гра» (#95) is not built yet and a full match takes 40 min, so the nightly `@release` smoke plays onboarding → a turn against bots → leave → a room by code with a second browser → both on the board → leave. A full match to the end stays a device row (decision 5); when #95 lands, the smoke starts with it.

## Acceptance criteria
- [ ] `slo-report` with table tests for the budget math (each SLI at, just above and just below its threshold; empty week; week with a planned drain) and the weekly workflow (extra care: .github).
- [ ] `browserslist` in the client; build output targets it; the banner shows on a user agent below the list (unit test on the matcher) and never blocks play.
- [ ] Playwright release smoke runs on the five projects of decision 4 and passes on main.
- [ ] `docs/release/checklist.md` with every row of decision 6; automated rows linked to their CI run or issue.
- [ ] Device rows (decision 5) filled with device model, OS and browser version, numbers and date by Pasha or with him on a Remote Control session.
- [ ] Two consecutive weekly issues show «pass» on every SLI; beta numbers recorded.

## Must not change
- Engine, protocol and game rules; server behaviour (the report only reads metrics).
- The 5 MB budget and motion thresholds (they come from #79 and the motion requirements, not from here).

## How to verify
```
pnpm lint && pnpm typecheck && pnpm test
pnpm --filter @rollisle/client e2e --project=chromium --project=firefox --project=webkit --grep @release
FLY_METRICS_TOKEN=… SENTRY_READ_TOKEN=… pnpm --filter @rollisle/server slo-report --weeks 2
pnpm --filter @rollisle/server metrics
```

## Risks
- Low traffic in the first weeks makes the ratios noisy (one abandoned match out of 50 is 2%); the report shows absolute counts beside ratios, and a week with < 200 matches passes the «lost matches» row only with ≤ 1 lost match.
- Only two real devices: a third-party device cloud costs money and is not planned; widening the device set is Pasha's call.
- Safari version facts (16.4 for Web Push and Wake Lock) are re-checked against MDN when the checklist is filled.

## Depends on
#127, #126 (and through them #125); rows link to #73, #74, #75, #79, #100, #108, #122, #123, #124, #129.
