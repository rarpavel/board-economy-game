# 101 · Quick phrases and emoji, mute, 1 reaction per 2 s

Issue #101 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes. Room protocol: run /security-review.

## Goal
Players (and bankrupt spectators) can send one of 12 quick phrases or a fixed emoji set during a match, at most one reaction per 2 s, and can mute any player from their avatar. No free text anywhere.

## Context
- Spec §12 «Спілкування» (D39: only quick phrases and emoji; mute on the avatar; at most 1 reaction per 2 s; free chat is out of MVP), §10 (spectator keeps phrases and emoji), §13 «Чужий хід» (emoji on the others' turn plate, К7).
- texts-v1 §4.11 (12 phrases `qp.*`, the same for every skin, translated by the receiver's locale: the server sends the id, not text).
- UX v2 §6.4 (others' turn: emoji), §6.9 (spectator), missing screens C16, C17.
- Code: protocol `client.ts`/`server.ts` (Zod for every message, token bucket 10/s burst 20), server `match-room.ts`, client `match/PlayerPanel.tsx`.

## Decisions
1. **Protocol** (extra care; `PROTOCOL_VERSION` bump) (прийнято за дорученням Pasha): client message `{ type: 'react', id: ReactionId }`, `ReactionId` = enum of the 12 `qp.*` ids plus 8 emoji ids `em.*` (👍 👏 😄 😮 😅 🤔 🎉 🙏; emoji as ids, the client maps them to glyphs). Server broadcast `{ type: 'reaction', seat, id, at }` to all members and spectators. Not journaled (not a game action) and not stored.
2. **Rate limit**: server-side, per member: one accepted reaction per 2 000 ms; earlier ones are dropped silently (no error toast; the client also greys the button for 2 s). This is on top of the room token bucket.
3. **Mute** is local to the muting client (device storage per match: `rl.mute.{matchId}` = seat list): reactions from muted seats are not shown. The avatar menu has «Вимкнути реакції» / «Увімкнути реакції»; a muted avatar shows a small icon. No server state, nothing told to the muted player.
4. **Who can send**: seated humans and bankrupt spectators of the match (§10); not external spectators of `SpectateOptions` (they only watch), not bots.
5. **UI**: a reaction button next to «Обмін» on the others' turn plate and in the own-turn bottom bar; opens a 2-row picker (phrases, emoji), 44 pt targets, keyboard and screen reader operable; a received reaction shows as a bubble at the sender's avatar for 2.5 s (fade only in `reduced`/`none` modes, #89) and is announced politely by the Plan live region (UX v2 §7.2) as «{nick}: {phrase}».

## Acceptance criteria
- [ ] Zod schema: only listed ids; any text field rejected.
- [ ] Server tests: broadcast to members and spectators; second reaction within 2 s dropped; bankrupt spectator can send; external spectator and bot cannot; nothing written to the journal or DB.
- [ ] Client: picker, bubble, mute toggle (persists through reload in the same match), muted seat's reactions hidden; locale of the receiver used (UK sender, EN receiver sees «Good game!»).
- [ ] a11y: picker keyboard path; live announcement; targets ≥44 pt.
- [ ] Copy: `qp.*` from texts-v1 §4.11; mute labels added to texts-v1.md if missing (UK + EN) and named in the PR.

## Must not change
- Engine, journal, projection rules.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/protocol test && pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- Reaction spam across many seats: the per-member limit caps a 5-player room at 2.5 reactions/s total.

## Depends on
#92.
