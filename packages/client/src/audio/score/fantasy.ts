/**
 * The glimmering isle (skin.fantasy): a small harp, a music box and an ocarina over soft strings, mostly in F Lydian and
 * D Dorian; night crickets, a small bird and a high wind over the clouds. Original tunes. White keys only, as in ua.ts:
 * the game's cues are in C major.
 */
import { cricket, tit, wind } from '../nature.ts';
import type { Score } from './types.ts';

const score: Score = {
  chords: {
    Flyd: 'F2 C3 A3 B3 E4',
    Fmaj7: 'F2 C3 A3 C4 E4',
    G6: 'G2 D3 B3 D4 E4',
    Gsus: 'G2 D3 C4 D4 G4',
    Dm9: 'D3 A3 C4 E4 F4',
    Dsus: 'D3 A3 D4 E4 G4',
    Am9: 'A2 E3 B3 C4 E4',
    Em7: 'E2 B2 G3 B3 D4',
    Cadd9: 'C3 G3 D4 E4 G4',
  },
  accompaniment: { kind: 'string', decay: 2.6, bright: 0.4, gain: 0.32 },
  first: {
    kind: 'bar',
    partials: [
      [1, 1, 2.2],
      [3, 0.16, 0.9],
      [6.2, 0.07, 0.3],
    ],
    gain: 0.19,
  },
  second: { kind: 'pipe', harmonics: [1, 0.12, 0.05], gain: 0.085 },
  pad: { kind: 'pad', cutoff: 750, gain: 0.018 },
  pieces: [
    {
      name: 'glimmer',
      beat: 0.74,
      beats: 3,
      figures: ['0 1 2 3 4 3', '0 - 2 - 4 -', '0 2 4 3 2 1'],
      sections: {
        a: {
          chords: 'Flyd G6 Flyd Em7 Dm9 Am9 Flyd Gsus',
          tune: 'C5:1 E5:1 B4:1 | D5:2 G4:1 | A4:1 B4:1 E5:1 | D5:3 | F5:1 E5:1 A4:1 | C5:2 B4:1 | A4:1 E4:1 B4:1 | G4:3',
        },
        b: {
          chords: 'Dm9 Em7 Fmaj7 G6 Am9 Em7 Dm9 Gsus',
          tune: 'A4:2 F4:1 | G4:1 B4:2 | C5:1 A4:1 E5:1 | D5:2 -:1 | E5:1.5 D5:.5 C5:1 | B4:1 G4:2 | F4:1 E4:1 A4:1 | D4:2 G4:1',
        },
      },
      forms: [
        [
          { section: 'a', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: true },
          { section: 'b', figure: 2, lead: 'second', pad: false },
          { section: 'a', figure: 0, lead: null, pad: true },
          { section: 'b', figure: 1, lead: 'first', pad: true },
          { section: 'a', figure: 2, lead: 'second', pad: true },
        ],
        [
          { section: 'b', figure: 1, lead: null, pad: true },
          { section: 'b', figure: 0, lead: 'second', pad: true },
          { section: 'a', figure: 2, lead: 'first', pad: false },
          { section: 'b', figure: 0, lead: null, pad: true },
          { section: 'a', figure: 1, lead: 'second', pad: true },
          { section: 'b', figure: 2, lead: 'first', pad: true },
        ],
      ],
    },
    {
      name: 'snail coach',
      beat: 0.7,
      beats: 4,
      figures: ['0 - 2 - 1 - 3 -', '0 - 3 2 1 - 3 4', '0 - - 2 - 3 - -'],
      sections: {
        a: {
          chords: 'Dm9 G6 Dm9 Cadd9 Dm9 G6 Am9 Dsus',
          tune: 'D5:1.5 A4:.5 F4:1 A4:1 | B4:1 D5:1 G4:2 | A4:.5 C5:.5 D5:1 F5:1 E5:1 | D5:1 C5:1 G4:2 | F4:1 A4:1 D5:1.5 C5:.5 | B4:1 G4:1 E5:2 | C5:1 E5:.5 C5:.5 B4:1 G4:1 | A4:3 -:1',
        },
        b: {
          chords: 'Fmaj7 Cadd9 G6 Am9 Fmaj7 Cadd9 Em7 Dsus',
          tune: 'C5:2 A4:1 F4:1 | E4:1 G4:1 C5:2 | D5:1.5 B4:.5 G4:1 B4:1 | C5:1 A4:3 | E5:1 C5:1 A4:1 C5:1 | D5:.5 E5:.5 G5:1 E5:2 | D5:1 B4:1 E4:1 G4:1 | A4:4',
        },
      },
      forms: [
        [
          { section: 'a', figure: 2, lead: null, pad: false },
          { section: 'a', figure: 0, lead: 'second', pad: true },
          { section: 'b', figure: 1, lead: 'first', pad: true },
          { section: 'a', figure: 0, lead: null, pad: true },
          { section: 'a', figure: 1, lead: 'first', pad: false },
        ],
        [
          { section: 'b', figure: 2, lead: 'second', pad: true },
          { section: 'a', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: true },
          { section: 'b', figure: 0, lead: null, pad: false },
          { section: 'a', figure: 2, lead: 'second', pad: true },
        ],
      ],
    },
    {
      name: 'dragon asleep',
      beat: 0.94,
      beats: 4,
      figures: ['0 1 2 3 4 3 2 1', '0 - 2 - 3 - 4 -'],
      sections: {
        a: {
          chords: 'Am9 Flyd Cadd9 G6 Am9 Flyd',
          tune: 'E4:1 C5:2 B4:1 | A4:3 E4:1 | G4:1 D5:1 E5:2 | D5:1 B4:3 | C5:1 E5:2 D5:1 | B4:1 A4:3',
        },
        b: {
          chords: 'Fmaj7 Em7 Dm9 Am9 Fmaj7 Gsus',
          tune: 'A4:2 C5:1 E5:1 | D5:2 B4:2 | F5:1 E5:1 C5:1 A4:1 | B4:2 E4:2 | C5:1.5 A4:.5 F4:2 | G4:4',
        },
      },
      forms: [
        [
          { section: 'a', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: true },
          { section: 'b', figure: 1, lead: 'second', pad: true },
          { section: 'a', figure: 0, lead: null, pad: true },
          { section: 'b', figure: 0, lead: 'first', pad: false },
        ],
        [
          { section: 'b', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 1, lead: 'second', pad: true },
          { section: 'b', figure: 0, lead: 'first', pad: true },
          { section: 'a', figure: 0, lead: null, pad: false },
          { section: 'a', figure: 1, lead: 'first', pad: true },
        ],
      ],
    },
  ],
  bed: { make: (rate) => wind(rate, 760), gain: 0.06 },
  nature: [
    { make: cricket, every: [10, 26], gain: 0.05, rates: [0.88, 1, 1.1] },
    { make: tit, every: [25, 60], gain: 0.05, rates: [0.92, 1, 1.06] },
  ],
};
export default score;
