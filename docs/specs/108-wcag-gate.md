# 108 · WCAG table of UX spec v2 passed

Issue #108 (stage D, gate). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
Every row of the WCAG 2.1 AA table in UX spec v2 §7.5 has evidence — an automated check where one exists, a recorded manual check otherwise — and the stage D accessibility criterion «Таблиця WCAG UX v2 пройдена» (spec §16в step 6, MVP plan stage D) is met.

## Context
- UX v2 §7.5 (20 rows: 1.1.1 … 4.1.3 with how each is covered), §2, §7.1–7.4; spec §16в step 6 (D211: «Таблиця WCAG UX v2 пройдена»); D209; audit R7-3 M17 (2.2.1 depends on the host; 10 s role and auction timers with a screen reader are unrealistic) — answered by D209 personal ×2 (#106).
- Contrast and colour-blindness script of the audits: `/mnt/project-files/audit-round6/4/checks.py`, design audit D2 scripts `/mnt/project-files/audit-design/2/` (contrast, CVD, targets).
- Code after #103–#107: all layouts, «План», settings; #92 UI kit.

## Decisions
1. **Evidence file** (прийнято за дорученням Pasha): `docs/a11y/wcag-report.md`, one row per §7.5 criterion with: status (pass / fail / n.a.), method (axe rule ids, Playwright test name, script, manual step), date, and a link to the artifact. The gate passes only when every row is «pass» or a justified «n.a.».
2. **Automated**: `@axe-core/playwright` (dev dependency, extra care) runs on 20 representative screens × 3 layouts (desktop 1440×900, landscape 844×390, portrait 360×640) in UK and EN, with tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`. Zero violations, or each remaining one listed in the report with a reason (e.g. canvas, which is `aria-hidden`). A CI job `pnpm --filter @rollisle/client e2e:a11y` runs it on every PR from here on.
3. **Contrast and CVD**: a Node port of the audit checks (`packages/client/scripts/a11y-colors.ts`) reads `tokens.json` and every skin pack's accents (#77/#84/#117) and asserts 4.5:1 text, 3:1 graphics and focus ring, and distinguishable owner colours under protanopia/deuteranopia/tritanopia simulation (ΔE threshold from the audit script). Runs in `pnpm test`.
4. **Manual**: VoiceOver (macOS Safari, iOS Safari), TalkBack (Android Chrome), NVDA (Windows Firefox) walk through the #106 checklist; keyboard-only on desktop. Results recorded in the report. Devices: Pasha's from #7; NVDA can run in a Windows VM. If a device is missing, that row stays open and the gate waits (it is a type:gate issue).
5. **Fixes** found here go into small follow-up PRs referencing #108 and the failing row; the report is updated in the same PR as the fix.

## Acceptance criteria
- [ ] `docs/a11y/wcag-report.md` with all 20 rows of UX v2 §7.5, each with status, method and artifact.
- [ ] axe job: 0 violations on the 120 screen/layout/locale combinations, or each exception justified in the report.
- [ ] Colour script passes for the UI tokens, the Ukrainian skin and the neutral skin.
- [ ] 2.2.1 row: evidence that «Без таймерів» (solo), «Спокійний темп» (room) and personal ×2 (D209) work, from #66/#68/#106 tests.
- [ ] Manual rows (screen readers, keyboard) filled with date and device.
- [ ] The CI a11y job is added to `.github/workflows/ci.yml` and to the auto-merge workflow's required checks (extra care: .github).

## Must not change
- Engine, protocol, server behaviour; game rules.

## How to verify
```
pnpm lint && pnpm typecheck && pnpm test
pnpm --filter @rollisle/client e2e:a11y
```

## Risks
- Manual checks depend on devices (#7). The gate states that explicitly instead of passing on emulation.

## Depends on
#106, #107.
