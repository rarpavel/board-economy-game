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

The four lines of 18.12.2026 are Pasha's answers on decision cards in the project thread, relayed to the working session by the project assistant.

- 18.12.2026 · G2 validation · run the landing / fake-door test (≥ 300 paid visitors) in parallel with the stage 3 playtest · Pasha · [pipeline G2](#debts-of-earlier-stages)
- 18.12.2026 · budget · up to $100 per month for tests and running costs · Pasha
- 18.12.2026 · monetization · cosmetics only (skins) · Pasha · [README](../../README.md)
- 18.12.2026 · adoption · adopted at stage 3 Prototype; gates G1 and G2 were not formally held, their open items are listed under «Debts of earlier stages» · Pasha

## Existing documents by stage

Existing documents are linked, not copied. `docs/product/spec.md` v9 stays normative for rules (D188).

| Stage | Output in the pipeline | Where it lives now |
| --- | --- | --- |
| 0 Idea | `00-idea.md` | [README.md](../../README.md) («Мета», «Що вирішив Pasha (13.12.2026)») |
| 1 Investigate | `01-market.md`, IP and compliance check | [docs/market-legal-research.md](../market-legal-research.md); payments: [ADR 0005](../adr/0005-payments.md) |
| 2 Concept | `02-gdd.md` | [spec v9](../product/spec.md) with [edge-cases.md](../product/edge-cases.md), [event-deck.md](../product/event-deck.md), [engine-draft.md](../product/engine-draft.md) |
| 2 Concept | meta and economy inputs | [meta-game.md](../product/meta-game.md) |
| 2 Concept | skin content, UX, copy | [neutral-skin.md](../product/neutral-skin.md), [ux-spec-v2.md](../product/ux-spec-v2.md), [missing-screens.md](../design/missing-screens.md), [texts-v1.md](../product/texts-v1.md), [motion-engine-requirements.md](../product/motion-engine-requirements.md) |
| 3 Prototype | playable core loop | `packages/engine`, `server`, `client`, `bots`; map in [architecture.md](../architecture.md); playtest server: [ops/playtest.md](../ops/playtest.md) |
| 3 Prototype | calibration before playtests | [specs/59-stage-a-calibration.md](../specs/59-stage-a-calibration.md) |
| 4 Production | early inputs | stage B specs in [docs/specs/](../specs/README.md) (#62–#79), [ADRs](../adr/README.md) |

## Debts of earlier stages

Stage 1 (G1 was not held):

- rough unit economics;
- run cost estimate against the budget above.

Stage 2 (G2 was not held):

- validation test: landing or fake-door, ≥ 300 paid visitors, conversion ≥ 10% (`growth/validation.md`); runs in parallel with stage 3;
- `art/style-guide.md` (only the historical [04-visual-brief.md](../stages/04-visual-brief.md) exists);
- `economy.md`: store and pricing in one document.

## Missing for G3

- `03-playtest.md`: playtest with ≥ 5 outside players (≥ 60% finish a session, ≥ 40% would play again unprompted, no fair-play violation). The items «5 matches with friends» in the stage A calibration report are still open.

## Layout of docs/studio/

- 00-idea.md, 01-market.md, 02-gdd.md, 03-playtest.md, 05-beta-report.md, 06-launch-report.md
- economy.md, levels.md
- art/ (style-guide.md, sources.md, briefs/)
- growth/ (validation.md, landing.md, store-listing.md, creatives/)
- analytics/ (events.md, dashboards.md)
- gates/G{n}.md, retro/R{n}.md, liveops/
