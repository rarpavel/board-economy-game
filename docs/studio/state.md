# Rollisle: studio state

Plugin version at start: 0.1.1 (adopted; the game was already in progress)
Stage: 3 Prototype
Budget: up to $100 per month for tests and running costs (set by Pasha, 18.12.2026). Tight for the G2 validation test with ≥ 300 paid visitors: the test may need to be stretched over several months or scaled down. The number changes only by Pasha's decision.
Platforms: web → Steam → mobile (studio default; spec §16)
Monetization: cosmetics only (skins), per README and spec v9 (Pasha, 18.12.2026)

## Threshold overrides

None. (Format: gate, metric, new value, reason, date, «decided by Pasha».)

## Decision log

Newest first. One line each: date · gate or topic · decision · who (Pasha, or «прийнято за дорученням Pasha») · link.

Lines marked «Pasha» are his answers on decision cards in the project thread, relayed to the working session by the project assistant; on 18.12.2026 he confirmed in the thread that he answered the cards himself. «On behalf» = recommended option taken on Pasha's behalf by the project assistant, open to his review.

- 18.12.2026 · G2 landing · on ralevio.com, no Rollisle domain for now; accepted risk: the name is public before the domain is held; #124 is not a precondition of the first ad · Pasha · [growth/validation.md](growth/validation.md)
- 18.12.2026 · G2 lawyer · the first ad runs with conservative default terms; the lawyer stays before the public launch · Pasha
- 18.12.2026 · G3 legal basis · closed test with adults only and the consent text of the plan's section 11 · Pasha · [03-playtest.md](03-playtest.md)
- 18.12.2026 · G3 playtest · two hosted rooms plus 3–5 solo sessions; fix the invite-link 404 on the playtest server before the first session (normal repo workflow, not started); analytics stays off there; U4 cut-off 7 days · on behalf
- 18.12.2026 · G2 validation · Ukraine only, 300 visitors per round, two rounds in total; landing with a closed-beta waitlist; conversion = valid new email with consent; audience 18+ · on behalf
- 18.12.2026 · G2 validation plan · landing with a closed-beta waitlist, Ukraine, 18+, first-party anonymous counters, no ads before January 2027; plan only, nothing published or spent · прийнято за дорученням Pasha (growth), open for his review · [growth/validation.md](growth/validation.md)
- 18.12.2026 · G3 playtest plan · adults 18+, invite 10–12 for ≥ 5 sessions, two hosted rooms plus solo «Перша гра» sessions; definitions of «session finished», «would play again unprompted» (U1–U4) and fair-play violations (F1–F5) · прийнято за дорученням Pasha (playtest-qa), open for his review · [03-playtest.md](03-playtest.md)
- 18.12.2026 · G2 validation · run the landing / fake-door test (≥ 300 paid visitors) in parallel with the stage 3 playtest · Pasha · [pipeline G2](#debts-of-earlier-stages)
- 18.12.2026 · budget · up to $100 per month for tests and running costs · Pasha
- 18.12.2026 · monetization · cosmetics only (skins) · Pasha · [README](../../README.md)
- 18.12.2026 · adoption · adopted at stage 3 Prototype; gates G1 and G2 were not formally held, their open items are listed under «Debts of earlier stages» · Pasha

## Existing documents by stage

Existing documents are linked, not copied. `docs/product/spec.md` v9 stays normative for rules (D188). Map checked against `main` at df427bb (18.12.2026).

| Stage | Output in the pipeline | Where it lives now |
| --- | --- | --- |
| 0 Idea | `00-idea.md` | [README.md](../../README.md) («Мета», «Що вирішив Pasha (13.12.2026)») |
| 1 Investigate | `01-market.md`, IP and compliance check | market and legal research of 13.12.2026 ([original](https://claude.ai/artifact/5r9h5N4dWaSvUHVh87Hw27), kept outside the repository); payments: [ADR 0005](../adr/0005-payments.md) |
| 1 Investigate | run cost | cost controls: [ops/costs.md](../ops/costs.md), `ops/budget.json` (monthly budgets still `null`) |
| 2 Concept | `02-gdd.md` | [spec v9](../product/spec.md) with [edge-cases.md](../product/edge-cases.md), [event-deck.md](../product/event-deck.md), [engine-draft.md](../product/engine-draft.md) |
| 2 Concept | meta and economy inputs | [meta-game.md](../product/meta-game.md); shop and billing: [specs/119](../specs/119-entitlements-shop-flag.md), [specs/129](../specs/129-web-billing.md) |
| 2 Concept | skin content, UX, copy | [neutral-skin.md](../product/neutral-skin.md), [ux-spec-v2.md](../product/ux-spec-v2.md), [missing-screens.md](../design/missing-screens.md), [texts-v1.md](../product/texts-v1.md), [motion-engine-requirements.md](../product/motion-engine-requirements.md) |
| 3 Prototype | playable core loop | `packages/engine`, `protocol`, `server`, `client`, `bots`; map in [architecture.md](../architecture.md); playtest server: [ops/playtest.md](../ops/playtest.md) |
| 3 Prototype | calibration before playtests | [specs/59](../specs/59-stage-a-calibration.md), [specs/98 report](../specs/98-bot-calibration-report.md) |
| 4 Production | build | reliable room and recovery (#62–#68), guest identity and accounts with Google, Apple and Discord sign-in (#69, #109), hub, onboarding and age gate, first game, hints (#93–#96), friends, invites, league, XP, achievements, weekly goals, web push (#99, #110–#116, #120), motion and sound (#88–#91), layouts and «План» layer (#103–#108), EN (#118); specs in [docs/specs/](../specs/README.md), [ADRs](../adr/README.md) |
| 4 Production | skins | `packages/skins`: packs `island` 0.2.0 and `ua` 0.1.0, signed build and R2 publish (#77, #84, #117) |
| 4 Production | store | entitlements and web checkout against a fake provider, behind `SHOP_ENABLED` (#119, #237) |
| 4 Production | `analytics/events.md` | [specs/100-analytics.md](../specs/100-analytics.md), event list in texts-v1 §10, code in `packages/server/src/analytics`, `pnpm --filter @rollisle/server metrics` |
| 4 Production | release checklist | [release/checklist.md](../release/checklist.md): 15 rows, all «pending» |
| 4 Production | privacy and ops | [privacy/retention.md](../privacy/retention.md); [ops/README.md](../ops/README.md), [deploy.md](../ops/deploy.md), [backups.md](../ops/backups.md), [costs.md](../ops/costs.md) |

Engineering is ahead of the studio stage: most of the stage 4 build is merged, while the gates G1–G3 have not been held. The stage stays 3 until Pasha decides G3.

## Debts of earlier stages

Stage 1 (G1 was not held):

- rough unit economics;
- run cost estimate against the budget above; `ops/budget.json` has no monthly numbers yet (Pasha, #71).

Stage 2 (G2 was not held):

- validation test: landing or fake-door, ≥ 300 paid visitors, conversion ≥ 10%; runs in parallel with stage 3. Plan: [growth/validation.md](growth/validation.md); not run, no landing or waitlist exists yet. By the plan's estimate one round of 300 visitors fits $100 only in Ukraine (about $37–144), and the kill rule may need two rounds;
- `art/style-guide.md` (only the historical [04-visual-brief.md](../stages/04-visual-brief.md) exists) and `art/sources.md` (tools and licences of generated art; skin manifests carry a `sources` field);
- `economy.md`: store and pricing in one document.

## Missing for G3

- [03-playtest.md](03-playtest.md) holds the plan and an empty report. The playtest itself has not run: ≥ 5 outside players, ≥ 60% finish a session, ≥ 40% would play again unprompted, no fair-play violation. Recruiting, consent and hosting are Pasha's.
- Found while planning (18.12.2026), not fixed yet: invite links `/r/…`, `/c/…`, `/f/…` return 404 on the playtest server (`deploy/playtest/Caddyfile` has no fallback to `index.html`); product analytics are off there (`ANALYTICS_PID_KEY` is not passed in `deploy/playtest/compose.yml`).
- The items «5 matches with friends» in the stage A calibration report are still open; the plan lists them as secondary observations.

## Open for G4 (already visible)

- one row of 15 of the [release checklist](../release/checklist.md) passes (29.12.2026); open are, among others, Pasha's: real devices, ToS, privacy policy and DPIA with the lawyer (#123), domain and handles (#124), billing provider before `SHOP_ENABLED` (#129);
- analytics events are implemented; «live and verified» needs production data.

## Layout of docs/studio/

- 00-idea.md, 01-market.md, 02-gdd.md, 03-playtest.md, 05-beta-report.md, 06-launch-report.md
- economy.md, levels.md
- art/ (style-guide.md, sources.md, briefs/)
- growth/ (validation.md, landing.md, store-listing.md, creatives/)
- analytics/ (events.md, dashboards.md)
- gates/G{n}.md, retro/R{n}.md, liveops/
