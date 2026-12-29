/**
 * The city under the sea (skin.reef): a glass harp and a soft low pipe over rounded, slowly plucked strings, two drifting
 * tunes and a small dance of the lantern fish; bubbles now and then, a whale far away and the water's deep breath.
 * Original tunes. White keys only, as in ua.ts: the game's cues are in C major.
 */
import { bubbles, whale, wind } from '../nature.ts';
import type { Score } from './types.ts';

const score: Score = {
  chords: {
    Cmaj9: 'C3 G3 B3 D4 E4',
    Cadd9: 'C3 G3 D4 E4 G4',
    Dm7: 'D3 A3 C4 F4 A4',
    Dm9: 'D3 A3 C4 E4 F4',
    Em7: 'E2 B2 G3 B3 D4',
    F6: 'F2 C3 A3 D4 F4',
    Fmaj7: 'F2 C3 A3 C4 E4',
    Fmaj9: 'F2 C3 G3 A3 E4',
    G6: 'G2 D3 B3 D4 E4',
    Gsus: 'G2 D3 C4 D4 G4',
    G: 'G2 D3 B3 D4 G4',
    Am7: 'A2 E3 G3 C4 E4',
    Am9: 'A2 E3 B3 C4 E4',
    C: 'C3 G3 C4 E4 G4',
    F: 'F2 C3 A3 C4 F4',
  },
  accompaniment: { kind: 'string', decay: 2.6, bright: 0.26, gain: 0.36 },
  first: {
    kind: 'bar',
    partials: [
      [1, 1, 2.8],
      [2, 0.2, 1.7],
      [3, 0.05, 0.9],
    ],
    gain: 0.2,
  },
  second: { kind: 'pipe', harmonics: [1, 0.14, 0.05], gain: 0.085 },
  pad: { kind: 'pad', cutoff: 520, gain: 0.027 },
  pieces: [
    {
      name: 'light through water',
      beat: 0.9,
      beats: 4,
      figures: ['0 1 2 3 4 3 2 1', '0 - 2 - 4 - 3 -', '0 - 1 3 - 2 4 -'],
      sections: {
        a: {
          chords: 'Cmaj9 Am9 Fmaj9 Gsus Cadd9 Em7',
          tune: 'E5:2 D5:1 B4:1 | C5:3 -:1 | A4:1 C5:1 G4:2 | D5:1.5 C5:.5 G4:2 | E4:1 G4:1 D5:2 | B4:3 -:1',
        },
        b: {
          chords: 'Fmaj7 Dm9 Am7 G6 Fmaj9 Cadd9',
          tune: 'C5:1 E5:2 C5:1 | F4:1 A4:3 | G4:1 C5:1 E5:2 | D5:2 B4:2 | A4:1.5 G4:.5 E4:2 | G4:4',
        },
      },
      forms: [
        [
          { section: 'a', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: true },
          { section: 'b', figure: 1, lead: 'second', pad: true },
          { section: 'a', figure: 2, lead: null, pad: true },
          { section: 'b', figure: 0, lead: 'first', pad: false },
        ],
        [
          { section: 'b', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 2, lead: 'second', pad: true },
          { section: 'b', figure: 0, lead: 'first', pad: true },
          { section: 'a', figure: 1, lead: null, pad: false },
          { section: 'a', figure: 0, lead: 'second', pad: true },
        ],
      ],
    },
    {
      name: 'lantern fish',
      beat: 0.58,
      beats: 6,
      figures: ['0 2 3 4 3 2', '0 - 3 1 - 4', '0 - 2 - 3 -'],
      sections: {
        a: {
          chords: 'C Am7 F G C F Dm7 Gsus',
          tune: 'G4:2 C5:1 E5:2 D5:1 | C5:3 G4:3 | A4:2 C5:1 F5:2 E5:1 | D5:4 -:2 | E5:2 D5:1 C5:2 G4:1 | A4:3 C5:3 | D5:2 A4:1 F4:2 A4:1 | G4:5 -:1',
        },
        b: {
          chords: 'Am7 Em7 F6 Cadd9 Dm7 Am7 F G',
          tune: 'E5:3 C5:2 A4:1 | B4:3 G4:3 | A4:2 D5:1 F5:3 | E5:4 -:2 | F5:2 D5:1 A4:2 C5:1 | E5:3 C5:3 | A4:2 C5:1 A4:3 | B4:3 D5:3',
        },
      },
      forms: [
        [
          { section: 'a', figure: 2, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: false },
          { section: 'b', figure: 1, lead: 'second', pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: true },
        ],
        [
          { section: 'b', figure: 2, lead: 'first', pad: true },
          { section: 'a', figure: 1, lead: 'second', pad: true },
          { section: 'b', figure: 0, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: false },
        ],
      ],
    },
    {
      name: 'pearl terraces at dusk',
      beat: 1.05,
      beats: 3,
      figures: ['0 - 2 3 4 3', '0 1 2 4 3 2'],
      sections: {
        a: {
          chords: 'Fmaj9 Cmaj9 Dm9 Am9 Fmaj7 Em7 Dm7 Gsus',
          tune: 'C5:2 A4:1 | G4:3 | F4:1 A4:1 E5:1 | C5:2 -:1 | A4:1 C5:1 E5:1 | D5:2 B4:1 | C5:1 A4:1 F4:1 | G4:3',
        },
        b: {
          chords: 'Am9 Fmaj9 Cadd9 G6 Am7 F6 Dm9 Cmaj9',
          tune: 'E5:2 B4:1 | C5:1 A4:2 | G4:1 E5:1 D5:1 | B4:3 | C5:2 E5:1 | F5:1 D5:2 | E5:1 C5:1 A4:1 | G4:3',
        },
      },
      forms: [
        [
          { section: 'a', figure: 0, lead: null, pad: true },
          { section: 'a', figure: 1, lead: 'second', pad: true },
          { section: 'b', figure: 0, lead: 'first', pad: true },
          { section: 'a', figure: 1, lead: 'first', pad: false },
        ],
        [
          { section: 'b', figure: 0, lead: 'second', pad: true },
          { section: 'a', figure: 1, lead: 'first', pad: true },
          { section: 'b', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'second', pad: true },
        ],
      ],
    },
  ],
  bed: { make: (rate) => wind(rate, 260), gain: 0.07 },
  nature: [
    { make: bubbles, every: [14, 36], gain: 0.035, rates: [0.9, 1, 1.12] },
    { make: whale, every: [40, 90], gain: 0.05, rates: [0.94, 1, 1.04] },
  ],
};
export default score;
