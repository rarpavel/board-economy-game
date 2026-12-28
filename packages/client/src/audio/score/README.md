# Soundtrack of a skin

Music and nature sounds are data played by code (`../soundtrack.ts`), not audio files: no licence rows, about 1 kB per
skin. Spec: `docs/product/changes/z580-soundtrack.md`.

## Add one

1. Copy `island.ts` to `<skin>.ts` and write your own `Score` (types and notation: `types.ts`).
2. Add a line to `SCORES` in `index.ts`: `'skin.<id>': () => import('./<skin>.ts')`. Until then the skin plays the
   island's soundtrack.
3. `pnpm --filter @rollisle/client test -- soundtrack` checks it: tunes fill their bars, notes and chords exist, a piece
   lasts 1.5–4 min and has at least two arrangements.
4. Listen: `node scripts/soundtrack-preview.ts skin.<id> out.wav 200` (from `packages/client`), with a second number (0, 1 …)
   for the piece and `--match` for the mix of a match.

## Keep to this

- **White keys only** (C major and its modes). The game's cues are in C major; other keys clash with «Твій хід».
- Tunes between C4 and G5, soft, with rests. It is heard for an hour behind a game.
- Loudness: near −27 LUFS from the preview without `--match` (`ffmpeg -i out.wav -af ebur128 -f null -`).
- Nature sounds outside 500 Hz–2 kHz where the cues are, or quiet and long (a gull, a wave); never a bell, a knock or a
  coin. New ones go to `../nature.ts`.
- Original tunes only: no known melody, not even a folk song.
