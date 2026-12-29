# Release checklist: public web (#128)

Decides «ready for public web» (spec v9 §16в step 8, D213; spec `docs/specs/128-release-checklist.md`). Every row needs evidence: a link to a CI run, an issue or a document, and a date. #128 closes only when every row is «pass»; no agent waives a row (decision 8).

Owner: **agent** = done and checked by an agent, **Pasha** = needs Pasha's accounts, devices, people or the lawyer. Mode (D212): **auto** = a job produces the evidence, **manual** = a person records it.

| # | Item | Owner | Mode | Pass when | Evidence | Date | Result |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Error budget, 2 weeks in a row (decision 1) | agent | auto | two consecutive «Error budget: week of …» issues (label `ops:report`) pass every row | | | pending |
| 2 | Load test at the target, 100 matches (#127) | agent + Pasha (staging accounts) | manual run | `docs/ops/release-capacity.md` passes every phase | | | pending |
| 3 | Browsers (decision 4): Playwright release smoke (`packages/client/e2e/release.e2e.ts`, `@release`) on chromium, firefox, webkit, Pixel 7, iPhone 13 | agent | auto | nightly run on main green | | | pending |
| 4 | Browsers on real devices: #7 Android in Chrome; #7 iPhone in Safari and as installed PWA (push arrives, Wake Lock holds) | Pasha | manual | all three pass | | | pending |
| 5 | Minimum device (decision 5), full Ukrainian and neutral skins: ≥ 55 fps, p95 frame ≤ 20 ms, 0 frames > 50 ms in `normal`; first board frame ≤ 8 s cold / ≤ 2 s warm on «Fast 4G»; 40-min match without a crash, heap at end ≤ 1.5× minute 5; 360×640 without horizontal scroll | Pasha (devices), agent (Remote Control) | manual | every number within its limit; device model, OS, browser version recorded | | | pending |
| 6 | WCAG report passed (#108) | agent | auto | report has no open failure | [wcag-report.md](../a11y/wcag-report.md): no known failure; real screen readers and the reading of slides (2.3.1) still to do | 29.12 | pending |
| 7 | Restore test passed within the last 30 days (#75) | agent | auto | `restore-test.yml` green, run ≤ 30 days old | | | pending |
| 8 | Cost alerts live (#73) | agent + Pasha (billing) | auto + one-time setup | 50/80/100% alerts fired in a test | | | pending |
| 9 | Sentry alerts and uptime monitor live (#74) | Pasha (account), agent | one-time setup | `docs/ops/README.md` setup steps dated; a test event reached email | | | pending |
| 10 | Retention runner on (#122) | agent | auto | runner ran in production within 24 h | | | pending |
| 11 | ToS, privacy policy and DPIA published, lawyer answers recorded (#123) | Pasha | manual | documents live, answers in the issue | | | pending |
| 12 | Domain and handles (#124) | Pasha | manual | domain serves the game | | | pending |
| 13 | `SHOP_ENABLED` is false unless #129 is done | agent | auto | production env checked | | | pending |
| 14 | Beta product numbers (decision 7): first match finished ≥ 60%, median match 35–60 min | agent | auto (`pnpm --filter @rollisle/server metrics`) | both within target; if not, the numbers go to Pasha (product decision) | | | pending |
| 15 | Beta findings triaged (#126) | agent + Pasha | manual | every finding has an issue or a «won't fix» reason | | | pending |

## Supported browsers (decision 3)
Last 2 major versions of Chrome, Edge, Firefox and Safari on desktop; Chrome and Samsung Internet (last 2) on Android 10+; Safari on iOS/iPadOS 16.4+ (Web Push for home-screen apps and Screen Wake Lock, D168, D189; re-check against MDN when filling row 4). Messenger in-app browsers: best effort with «Відкрити в браузері» (D131).
