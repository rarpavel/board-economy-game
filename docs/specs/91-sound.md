# 91 · Sound: effects, mixing, escalation

Issue #91 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal

The match has a sound layer: effects tied to the same server events as the motion timelines, a small mixer with music and effects volumes, escalation for big moments, and settings that respect the animation mode and the platform.

## Context

- Spec §15 (skin gives music and sounds), §13 (D168: no haptic on iOS web → visual signal; D30 timer last 5 s), §14.
- UX v2 §4.4 «Звук: музика, ефекти (повзунки з кнопками «−» і «+»), вібрація; увімкнено»; §3 (sound settings reachable from the match menu); §7.5 row 1.4.2 «Керування звуком (A)».
- Design audit D4-M8 (no escalation for levels 1–3, full group, bankruptcy, victory; no sound marks); D4 «Для рушія»: sound marks on the timeline.
- Code: #88 `motion/` timelines (one per server event), #89 modes, #84 skin pack.

## Decisions

1. **No new runtime dependency** (прийнято за дорученням Pasha): plain Web Audio API (`AudioContext`, one `GainNode` per bus: master → music, effects). Files are decoded once into `AudioBuffer`s. Howler.js is not needed for this scope.
2. **Sound marks on timelines**: `motion/` timelines carry labels (`sfx:dice`, `sfx:hop`, …); the `audio` module listens to label callbacks, so sound and motion never drift. Skip (#88) cuts long sounds with a 50 ms fade and plays only the final-state cue.
3. **Effect list** (MVP set, each a skin asset id `sfx.*`; the UI kit supplies the default for any id a skin lacks):
   | id                                                          | When                                                                              |
   | ----------------------------------------------------------- | --------------------------------------------------------------------------------- |
   | `sfx.dice`                                                  | dice throw and settle (double: `sfx.double` accent)                               |
   | `sfx.hop`                                                   | each visible hop (pitch varies ±2 semitones by a deterministic index, not random) |
   | `sfx.buy`                                                   | `PROPERTY_BOUGHT`                                                                 |
   | `sfx.coins.small` / `sfx.coins.big`                         | money transfer; big when amount ≥ 200 or ≥ 25% of the payer's cash                |
   | `sfx.build.1` / `.2` / `.3`                                 | level 1, 2, 3 (escalation, 3 with the star)                                       |
   | `sfx.group`                                                 | full group completed                                                              |
   | `sfx.card`                                                  | event card flip; `sfx.global` for global events                                   |
   | `sfx.auction.tick` / `sfx.auction.bid` / `sfx.auction.sold` | auction last 3 s ticks, a bid, the result                                         |
   | `sfx.trade.in`                                              | incoming trade offer                                                              |
   | `sfx.timer.warn`                                            | own decision timer last 5 s, once per second at most                              |
   | `sfx.bankrupt` / `sfx.win` / `sfx.lose`                     | bankruptcy; results screen place 1 / other                                        |
   | `sfx.ui.tap`                                                | main button press (quiet)                                                         |
4. **Music**: one optional loop per skin (`music.hub`, `music.match`), off in the pack until a track exists; volume default 50%. **Assets**: effects from CC0 sources (e.g. Kenney audio packs) with a `LICENSES.md` row per file in the pack; anything paid or commissioned is Pasha's call (money) and is not part of this issue.
   ✎ 28.12 (З580, З581): the music is synthesized per skin (`packages/client/src/audio/score/`), no `music.*` assets; it plays in the hub, the room and the match and steps back 12 dB under the cues that matter.
5. **Formats and budget**: Opus in WebM with an AAC/M4A fallback for Safari; effects mono 48 kHz; the first-frame budget (5 MB, #77/#79) does not include sounds: they load after the first frame.
6. **Settings** (UX v2 §4.4): music volume, effects volume (0–100 in steps of 10 with «−» / «+» buttons), «Вібрація» (app only; on iOS web the option reads «Візуальний сигнал», D168). Stored on the device (`rl.audio`) until accounts (#109). Defaults: effects 80, music 50, on.
7. **Modes** (#89): `none` plays only state cues (buy, coins, card, auction result, timer warn, results), no hop/dice rolls; `reduced` plays all effects without spatial pan; `fast` shortens cues with the timeline `timeScale` but never pitch-shifts. Browser autoplay: the `AudioContext` resumes on the first user gesture; the hub shows nothing about it.
8. **Mixing**: effects bus ducks music by 6 dB for 400 ms on `sfx.win`, `sfx.bankrupt`, `sfx.group`; a limiter (`DynamicsCompressorNode`) on master; at most 8 simultaneous voices, oldest `sfx.hop` dropped first. ✎ 28.12 (З581): the soundtrack alone also steps back 12 dB under «Твій хід», the countdowns, auctions, trade offers and the results.

## Acceptance criteria

- [ ] `audio` module with buses, limiter and voice cap; unit tests with a mocked `AudioContext` (voice cap, ducking schedule, resume on gesture).
- [ ] Every effect id of the table fires from its timeline label (test drives a journal fixture through `motion/` and records label → id).
- [ ] Escalation: levels 1/2/3, group, bankruptcy, win use distinct ids.
- [ ] Settings: volumes and mute persist; reachable from Settings and the match menu; buttons ≥44 pt; screen reader reads the value (WCAG 1.4.2: music can be stopped in ≤2 actions).
- [ ] Mode behaviour as decision 7 (unit per mode).
- [ ] `LICENSES.md` lists every sound file with source and licence; CI fails on a file without a row.
- [ ] No audio file in the first-frame set (budget test of #79 unchanged).

## Must not change

- Timers and server timing table; motion timings.

## How to verify

```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/client test -- audio
pnpm --filter @rollisle/skins test
```

## Risks

- iOS Safari suspends `AudioContext` in background: resume on `visibilitychange` foreground.
- CC0 effects may sound generic; final sound design can replace files by id without code changes.

## Depends on

#88 (timelines and labels). Skin asset ids come with #84.
