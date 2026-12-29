# tools

- `reference-engine/` – Python reference engine R9-2 (spec v8 with GUESS-R9-xx defaults). Read-only.
- `golden-export/` – exporter of golden replays for TS engine conformance (issue #13).

## Golden replays

A golden replay is the journal of one match: every system and player action in order, and the full engine state
after each accepted action. The TS engine must reproduce it exactly (docs/architecture.md, Conformance).

### Commands

Python 3.13, standard library only. From the repository root:

| Command                                                         | What it does                                                   |
| --------------------------------------------------------------- | -------------------------------------------------------------- |
| `python3 tools/golden-export/export.py committed`               | regenerate `golden/` (committed subset, 45 matches)            |
| `python3 tools/golden-export/export.py full --out DIR`          | full corpus, 1170 matches (about 40 s on 4 cores, ~31 MB)      |
| `python3 tools/golden-export/export.py verify DIR`              | replay journals alone (no seed), compare states and rejections |
| `python3 tools/golden-export/export.py diff golden DIR`         | same journals in two folders (reproducibility)                 |
| `python3 tools/golden-export/export.py coverage DIR`            | players, limits, tempos, modes, roles, scenario keys           |
| `python3 tools/golden-export/export.py select DIR`              | propose a committed subset from a full corpus                  |

CI job `golden` regenerates the committed subset and diffs it against `golden/`, then generates the full corpus,
verifies it, checks coverage and replays all of it through the TS engine (issue #33: at least 1000 journals,
0 divergences). The committed subset runs in `pnpm test` (conformance runner, `packages/engine/conformance/`,
issue #16); the full corpus runs locally with `GOLDEN_DIR=DIR pnpm --filter @rollisle/engine conformance:full`.

### Spec v9 overlay

The reference engine predates spec v9. `golden-export/v9.py` subclasses it, without touching
`reference-engine/`, and applies only spec v9 decisions and the rule changes after v9 (spec §25, D188):

| Decision | Reference (v8 reading)                                  | Golden (v9)                                                      |
| -------- | ------------------------------------------------------- | ---------------------------------------------------------------- |
| D249     | `SYS_TIMEOUT(awaitBuy)` always auctions                 | buys at nominal if cash suffices, else auction `timeout`         |
| D258     | `cardChoice.disabled` recomputed at choice time         | computed at draw, stored in `cardChoice.disabled`                |
| D255     | surrendered seat stays `active` while pending, then `bankrupt` | seat `status: 'surrendered'` from the moment of `FORFEIT`  |
| D261     | no `emergency` flag; codes `BID_TOO_HIGH`, `TRADE_CLOSED`, `TRADE_REVERSE_LOCK`; engine defers a limit during `roundStart` | `emergency` flag; codes `BID_ABOVE_CAP`, `TRADE_LAST_ROUND`, `TRADE_REVERSE_BLOCKED`; the room defers the limit, the engine rejects it during `roundStart` |
| D259     | room-specific payloads                                  | canonical payloads of engine-draft v9 §3 (below)                 |
| D269     | cash on both sides of a trade allowed (gross 67% check) | after v9 (spec §25 З8): cash on both sides → `TRADE_UNFAIR`, before every other trade check |

D255 note: every `FORFEIT` marks the seat `surrendered`, also a surrender in the seat's own debt (which is a
bankruptcy before that creditor, D42); a seat that went bankrupt without `FORFEIT` is `bankrupt`.

D258 reading: options are fixed when the card is drawn. If the time limit arrives while #5 waits for a choice,
"skip a turn" stays available (the card was drawn before the last round; D238 "#5 only payment" applies to a
card drawn in the last round). Same for #7 "cardTrade".

The room (`RoomV9`) is the reference room plus: debt timeouts go through `SYS_TIMEOUT{scope: 'debt'}`; tempos
`normal`, `calm`, `training`, `noTimers`, `firstGame` change only the room's time model; in fuzz modes the bots
also leave offers open, answer with the version they saw, jump to the cap of a cardTrade auction and try
`JAIL_PAY` without cash, so the corpus reaches the reference scenarios.

### File format

`golden/<id>.jsonl.gz`: gzip (mtime 0) of JSON lines with sorted keys. Id = `mode-tempo-nN-lLIMIT-tDEC-kK`.

1. Header: `{format: 'rollisle-golden/1', id, spec: 'v9', configVersion: 'core-v9', players, limitMin, tempo, mode, botDecisionSec, seed, reference}`.
2. One line per action, in order:
   - accepted: `{seq, action, ok: true, state}`;
   - rejected: `{seq, action, ok: false, error}`. The state is unchanged; `seq` is the seq the next accepted action
     will get. Rejected lines are probes (fuzz modes), a real room journals only accepted actions.
3. Footer: `{end: true, actions, entries, endReason, ranking, roles, stats}`; `stats` = branch counters of the
   reference and `rej:<TYPE>:<CODE>` counts, used for coverage only.

`action` is canonical (engine-draft v9 §3): `{seq, by, type, ...}`, `by` = seat index or `'system'`.

| Type                                   | Payload                                                                                   |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| `SYS_START`                            | `configVersion`, `settings: {matchLimitMin}`, `seatOrder`, `deckOrder` (20 ids), `globalMiniOrder` (G1–G6), `startObjects?` (5 players) |
| `SYS_ROLE_OFFERS`                      | `offers: {seat: [role, role]}`                                                            |
| `SYS_ROLE_RESOLVE`                     | `randomPicks: {seat: role}` for seats without a pick, `freeOrder` (6 roles, D104 fallback) |
| `SYS_GLOBAL_DRAW`                      | `order?` (permutation of G1–G6, present when the mini-deck draw pile is empty)            |
| `SYS_TIMEOUT`                          | `scope`, `turnId`; `dice`, `spare` for `turnStep` and `jailDecision` (D259)               |
| `ROLL`                                 | `dice: [d1, d2]`, `spare: {dice: [3], deckOrder: [20]}` (D108, D230)                      |
| `CARD_CHOOSE`                          | `option`, `cell?`, `spare`                                                                |
| `BID`                                  | `amount`, `expectedHigh`                                                                  |
| `BUILD`, `SELL_UPGRADE`, `MORTGAGE`, `REDEEM` | `cell`                                                                             |
| `BUILD_BASKET`                         | `cells`, `clientActionId`                                                                 |
| `TRADE_OFFER`                          | `to`, `give`, `get`; bundle `{cash, cells, jailPass}`                                     |
| `TRADE_COUNTER`                        | `offerId`, `expectedVersion`, `give`, `get`                                               |
| `TRADE_ACCEPT`                         | `offerId`, `expectedVersion`                                                              |
| `TRADE_REJECT`, `TRADE_CANCEL`, `SYS_TRADE_EXPIRE` | `offerId`                                                                     |
| others                                 | none                                                                                      |

`SYS_START` carries the config version, not the config: the runner builds `RulesetConfig` for that version, the
limit and the seat count. `SYS_SHUFFLE` and `SYS_DICE` never appear: dice and reshuffles are glued into the
action that needs them (engine-draft §3).

`state` is the reference state JSON, with `seq` added and engine-internal fields removed (`trades.*.fp`,
`limitPending`; `auction.liq` becomes the liquidation debtor seat or null). Field names are the reference's
(`stack`, `pos`, `mort`, `skip`, `pass` …); the conformance runner maps it to `MatchState` in one function (#16).
Room-owned fields (`zapasLeftMs`, timers, cooldowns) are not in it.

### Coverage and size budget

Corpus: 2–5 players; limits 15, 20, 25, 40, 60, 90; all five tempos; modes `base`, `fuzz` (random, often invalid
actions and surrenders), `forfeit` (surrenders during interrupts, D225); all 6 roles. `corpus.COVERAGE` maps the
reference scenarios to branch counters; `coverage` fails if any is not hit. S1 is an arithmetic proof with no
match; `scenarios.py` has S1–S16 (its README mentions S17–S18, which do not exist).

`firstGame` uses the preset's room timing (bots 2 s, no step timer) but ordinary role offers.

Not covered, because the reference has no such path: `FORFEIT` in `rolePick` (D261), `SYS_ROLE_RESOLVE` without
offers ("Persha hra" auto-Builder), `SYS_TRADE_EXPIRE`, `SYS_NO_HUMANS`. The TS engine needs unit tests there.

Budget for `golden/`: at most 5 MB and 60 journals (now 45, 0.4 MB). Larger sets belong to the full corpus.
`golden/` is protected once committed: regenerate it only with a human-approved change (AGENTS.md).

## skin-art

Building art of the skins in the style «Blender: глина»: `massing.py` (volumes per group and stage), `render.py`
(Blender as a Python module, Cycles on CPU, fixed isometric camera) and `export_webp.py` (384 px WebP sprites for
`packages/skins/packs/<id>/<version>/assets/buildings`). Needs `pip install bpy pillow`; not run in CI. Usage is in
the docstring of each script.

Size on the board, the same for every pack: a sprite is drawn `BUILDING_WIDTH` = 72 px wide on the 600 px canvas
(`diorama.ts`), and the plot (`*-tile` art) takes 0.6 of it, 43 px. Cell centres are at most 43 px apart along the road
(23–43 px on canvases 390 px and taller, down to 12 px on the lowest ones, a phone held sideways), so plots touch or
overlap on purpose and the board sorts them by Y. Buildings themselves are 21–43 px wide. This replaces
«building ≤70% of the cell» of the first art bible (#78): keep the framing of `render.py`, do not shrink the art.

The rest of the pictures share `clay.py` (materials, light, camera) and `props.py`: `portraits.py` (role characters),
`cards.py` (event scenes) and `pieces.py` (pawns, dice, corner signs, the fair, the island's volcano).
`export_pictures.py` turns the renders into a new pack version. `vignettes.py` drew the draft vector art of packs 1.1.x.
