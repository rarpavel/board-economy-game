# 112 · 19 level rewards and titles/frames

Issue #112 (stage D). Spec status: agent-ready for the code; final art of pawn sets and dice materials needs Pasha (see «Needs Pasha»), 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
Reaching a level grants its reward exactly once and forever; the player can equip frames, titles, pawn colours, dice materials and pawn sets, and others see them where the design says (room, results, player card), never as a gameplay advantage.

## Context
- Spec §12 «Прогрес» (19 rewards), «Валюта» (no in-game currency: rewards are granted directly), §1 (cosmetic only), D70, D77 (cheap classes: frames, titles, pawn colours, dice materials), D182 (choice in «Профіль → Вигляд»: frame, title, pawn colour, dice; frame = outer 3 pt ring of the avatar, the timer = inner ring; title under the nick in the room, results and player card, not in the match; pawn colour paints only the figure, owner colour by seat, D170), D72 (entitlements: account, item, source, platform, transaction, status; rewards are not revoked), D206.
- meta-game.md §3 (19 rewards by level: 2, 3, …, 10, then even levels to 30; classes; base pawns and dice for everyone), §8 (entitlements with source «рівень» / «досягнення»), M5, M6 (pawn sets pass the trade-dress table D41).
- texts-v1 §8.3 (final UK/EN names of level titles and frames: Новосілля, Вдала угода, Золота угода, Острівний час, «Ключі від острова» + frame «Корона острова»; colour renames: Мʼята, Мох, Графіт; Бурштин, Срібло unchanged).
- Specs: #111 (`onLevelUp(user, from, to)`, `user_progress`), #119 (`entitlements` table), #116 (screens), #92 (avatar with timer ring and frame ring), #77 (skin pack assets pipeline).

## Decisions
1. **Catalogue as data** (прийнято за дорученням Pasha): `packages/skins/cosmetics/catalog.json` + Zod schema `CosmeticItem { id, class: 'frame' | 'title' | 'pawnColor' | 'diceMaterial' | 'pawnSet', nameKey, assets?, source: { kind: 'level', level } | { kind: 'achievement', id } | { kind: 'shop' } | { kind: 'base' } }`. Names are i18n keys whose UK/EN text comes from texts-v1 §8 (import test like #84: catalogue ↔ docs must match). Server and client both read it (skins ← server, client is the allowed direction). Base pawn set and base dice are `kind: 'base'` and owned by everyone without a row.
2. **Rewards table** = meta-game §3 with texts-v1 §8.3 names: L2 frame Перший берег; L3 colour Мʼята; L4 title Новосілля; L5 ★ pawn set «Ремесла острова» (5 pawns); L6 colour Мох; L7 frame Мотузка; L8 title Вдала угода; L9 colour Графіт; L10 ★ dice «Розписна кераміка»; L12 frame Прибій; L14 title Золота угода; L16 dice «Дуб»; L18 colour Бурштин; L20 ★ pawn set «Маяки й вежі»; L22 frame Орнамент; L24 title Острівний час; L26 dice «Річкове скло»; L28 colour Срібло; L30 ★ frame «Корона острова» + title «Ключі від острова». A test asserts 19 levels and these ids.
3. **Grant**: `onLevelUp(user, from, to)` inserts `entitlements(user_id, item_id, source = 'level', platform = 'server', status = 'active')` for every level in `(from, to]` with `ON CONFLICT DO NOTHING` (unique `(user_id, item_id)`), so grants are idempotent and a rerun or a merge never duplicates. Level rewards and achievement rewards are never revoked (D72 revocation applies to refunds only). Analytics: none extra (`level_up` exists).
4. **Equip** (D182): `user_appearance(user_id pk, frame_id null, title_id null, pawn_color_id null, dice_id null, pawn_set_id)`; `PUT /api/profile/appearance { slot, itemId | null }` checks ownership (entitlement or base); analytics `cosmetic_equip { slot, item_id }`.
5. **Display** (протокол, extra care; `PROTOCOL_VERSION` bump): lobby members and the match's public seat profile carry `appearance: { frame?, title?, pawnColor?, dice?, pawnSet? }` as item ids (Zod: ids from the catalogue enum). Room: title under the nick in waiting room, results and player card only; frame ring on avatars everywhere; pawn colour and set paint the pawn on the board; dice material for that player's rolls. Never in the engine state or journal (D90 spirit: cosmetics are profile data). Spectator projection may show them (public).
6. **Assets** (прийнято за дорученням Pasha): frames and colours are vector/CSS made by the agent from the design-system tokens (outer 3 pt ring, D182); pawn sets and dice materials ship placeholder art (flat vector silhouettes per the meta-game names, checked against the D41 trade-dress table: no classic tokens) with `artDraft: true` in the catalogue until final art lands.
7. **Merge/delete** (#109 registries): union of entitlements by `(user_id, item_id)`; appearance = the account's; delete removes rows.

## Acceptance criteria
- [ ] Catalogue schema test; import test: every name key matches texts-v1 §8.3 / meta-game §3 (UK and EN).
- [ ] Grant tests: level 1 → 11 grants exactly the 9 items of levels 2–10 (level 11 has none); a rerun grants nothing; reaching 30 leaves 20 entitlement rows for the 19 rewards (level 30 gives a frame and a title).
- [ ] Equip: owned item accepted, foreign item 403, base items always allowed, `null` resets.
- [ ] Protocol: Zod schemas for `appearance`, lobby and seat profile tests; projection/spectator dump test still has no forbidden keys.
- [ ] Client: frame ring outside the timer ring on the avatar (#92 component), title visible in waiting room/results/player card and absent in the match HUD (Playwright).
- [ ] Merge/delete registry steps tested.

## Must not change
- Engine, journal, golden replays; gameplay (cosmetics never change rules).

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/skins test && pnpm --filter @rollisle/protocol test
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Needs Pasha (type:human, new issue «Art: cosmetic rewards»)
Final art for the 2 pawn sets (10 pawns) and 3 dice materials (Pasha + AI, art-tools.md pipeline), checked against the D41 trade-dress table. The code does not wait for it.

## Risks
- Showing cosmetics needs a protocol bump; keep fields optional so older clients ignore them.

## Depends on
#111, #119 (entitlements table), #92.

## Implementation notes (part 1: catalogue and server)
- Catalogue: `packages/skins/src/cosmetics.ts` (TypeScript data with the Zod schema `CosmeticItem`, not JSON, so every package imports it without a JSON loader). It also holds the skins of #119 (`class: 'skin'`) and the base pawns and dice (`source.kind: 'base'`, owned without a row, no name of their own). Item ids are `<class>.<slug>` (`frame.first-shore`, `pawnColor.mint`); `nameKey` is `cosmetic.<class>.<slug>`, and `name` carries the UK/EN text, checked against texts-v1 §8.3 and meta-game §3 by `cosmetics.test.ts`.
- Grant: `grantLevelRewards(tx, user, level)` in `server/src/shop/rewards.ts` inserts every reward of levels 2…level that is missing, inside the meta job's transaction when the level rises, and in the merge when the guest's XP raises the account's level. Granting all levels up to the current one makes reruns and missed grants heal themselves.
- Equip: `user_appearance` (migration 0014); `GET|PUT /api/profile/appearance { slot, itemId | null }`: wrong class or unknown item 400 `wrongSlot`, not owned 403 `notOwned`, base items always allowed, null resets.
- Players who levelled up before this shipped get their rewards on their next `GET /api/items` or `/api/profile/appearance` (`healLevelRewards`); `appearanceOf` drops items no longer owned (a refunded purchase).
- Part 2: `appearance` in the lobby and seat profile (protocol bump; the display uses `appearanceOf`, so a refunded item is not shown), the client (avatar rings, title, «Профіль → Вигляд»), `cosmetic_equip` analytics (#100), placeholder art for pawn sets and dice.

## Implementation notes (part 2a: frames and titles in the room)
- Protocol stays 8 (decision 5 said «bump»; additive messages instead, like `players`, `rematch`, `roleGain`, so no older client breaks): `lobbyAppearance { members: [{ slot, appearance }] }` to waiting-room members with every `lobby`, and `appearance { seats: [{ seat, appearance }] }` to every viewer (spectators too: no user ids) at the start, on join and when a member comes back. `Appearance` = optional `frame | title | pawnColor | diceMaterial | pawnSet`, each an item id of its own class (`frame.rope`); protocol may not import `@rollisle/skins`, so the id is checked by class pattern and a server test checks that every wearable catalogue item fits its slot.
- Server: `MatchRoom.appearance` (set in `server.ts` with a DB: `appearanceOf`, so a refunded item is not shown) is read once in `onAuth`; a failed read lets the player in without an appearance. The room shows what the player wore when they joined; a change in «Вигляд» shows from the next join.
- Client: `profile/Worn.tsx` (`FrameRing`, `WornTitle`, `appearanceMap`). Waiting room: ring + title under the name; match HUD (`PlayerPanel`): ring only, the title on the player card (avatar menu); results: the title in the player's row. No ring without a frame, so layouts and screenshot baselines without cosmetics do not change. Covered by jsdom tests; a Playwright check needs a DB-backed e2e (none without a DB yet).
- Part 2b (open): pawn colour/set on the board and dice material for that player's rolls (the data already arrives in `appearance`), placeholder art for pawn sets and dice, `cosmetic_equip` analytics (#100).

## Implementation notes (part 2b-1: pawn colour and dice material on the board)
- Design tokens `cosmetic-pawn-<slug>` (5 pawn colours) and `cosmetic-dice-<slug>` / `-pip` (3 materials) in `tokens.json` (placeholder values made by the agent, decision 6); `board/looks.ts` maps item ids to them, and a test checks every catalogue item has its tokens and pips at ≥3:1 on the face.
- `BoardView.setLooks`: the figure takes the pawn colour, the base keeps the seat's colour (D170); `roll(…, player)` draws the dice in the roller's material. An item this bundle has no token for shows the base look. Without cosmetics the board draws exactly as before.
- Pawn sets (decision 6 placeholders): `board/pawnShapes.ts` draws flat silhouettes of the meta-game §3 figures (jug, lantern, windmill, turtle, basket; lighthouse, water tower, bell tower, mill, observatory), none a classic token (D41). A set has five figures; the wearer stands as the figure of their player number (player 1 the first …) on the seat-coloured base, in their pawn colour (meta-game §3: the colour applies to any set) **(прийнято за дорученням Pasha)**.
- Still open: final art for sets and dice (Pasha), per-frame ring art, `cosmetic_equip` (#100).
