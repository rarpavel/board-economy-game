/**
 * The steam town (skin.steam): a music box and a small street organ over plucked strings, two waltz-like walks and a slow
 * look over the docks; far gulls, a puff of steam now and then and a low wind. Original tunes. White keys only, as in
 * ua.ts: the game's cues are in C major.
 */
import { gull, steam, wind } from '../nature.ts';
import type { Score } from './types.ts';

const score: Score = {
  chords: {
    C: 'C3 G3 C4 E4 G4',
    Cadd9: 'C3 G3 D4 E4 G4',
    Dm: 'D3 A3 D4 F4 A4',
    Dm9: 'D3 A3 C4 E4 F4',
    Em: 'E2 B2 G3 B3 E4',
    Em7: 'E2 B2 G3 B3 D4',
    F: 'F2 C3 A3 C4 F4',
    Fmaj7: 'F2 C3 A3 C4 E4',
    G: 'G2 D3 B3 D4 G4',
    G6: 'G2 D3 B3 D4 E4',
    Gsus: 'G2 D3 C4 D4 G4',
    Am: 'A2 E3 A3 C4 E4',
    Am9: 'A2 E3 B3 C4 E4',
  },
  accompaniment: { kind: 'string', decay: 1.7, bright: 0.5, gain: 0.35 },
  first: {
    kind: 'bar',
    partials: [
      [1, 1, 1.9],
      [2, 0.12, 1.2],
      [5.4, 0.09, 0.35],
    ],
    gain: 0.22,
  },
  second: { kind: 'pipe', harmonics: [1, 0.3, 0.16, 0.06], gain: 0.08 },
  pad: { kind: 'pad', cutoff: 680, gain: 0.021 },
  pieces: [
    {
      name: 'winding key',
      beat: 0.68,
      beats: 3,
      figures: ['0 - 2 3 2 3', '0 2 3 4 3 2', '0 - 3 - 2 -'],
      sections: {
        a: {
          chords: 'C Am F G C Em F G',
          tune: 'E5:1 G5:.5 E5:.5 C5:1 | C5:1 A4:1 E4:1 | F4:1 A4:1 C5:1 | B4:2 G4:1 | E5:1 D5:.5 C5:.5 G4:1 | B4:1 G4:1 E4:1 | A4:1 G4:1 F4:1 | G4:3',
        },
        b: {
          chords: 'Am Em F C Dm G Dm G',
          tune: 'A4:1 B4:1 C5:1 | B4:2 E5:1 | A4:1 C5:1 F5:1 | E5:2 -:1 | D5:1 F5:.5 D5:.5 A4:1 | B4:1 D5:1 G4:1 | F4:1 A4:1 D5:1 | B4:3',
        },
      },
      forms: [
        [
          { section: 'a', figure: 2, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: false },
          { section: 'b', figure: 1, lead: 'second', pad: true },
          { section: 'a', figure: 0, lead: null, pad: true },
          { section: 'b', figure: 2, lead: 'first', pad: true },
          { section: 'a', figure: 1, lead: 'second', pad: true },
        ],
        [
          { section: 'b', figure: 2, lead: null, pad: true },
          { section: 'a', figure: 1, lead: 'second', pad: true },
          { section: 'b', figure: 0, lead: 'first', pad: false },
          { section: 'b', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: true },
          { section: 'b', figure: 2, lead: 'second', pad: true },
        ],
      ],
    },
    {
      name: 'tea at five',
      beat: 0.62,
      beats: 4,
      figures: ['0 - 2 3 1 - 3 2', '0 3 2 3 1 3 2 4', '0 - - 3 1 - 2 -'],
      sections: {
        a: {
          chords: 'G F C G G Dm F G',
          tune: 'G4:.5 B4:.5 D5:1 B4:1 G4:1 | A4:1 C5:1 F4:2 | E4:.5 G4:.5 C5:1 E5:1 C5:1 | D5:2 B4:2 | D5:1 E5:.5 D5:.5 B4:1 G4:1 | F4:1 A4:1 D5:2 | C5:1 A4:1 F4:1 A4:1 | G4:3 -:1',
        },
        b: {
          chords: 'C Em F Am Dm G F Gsus',
          tune: 'E5:1.5 D5:.5 C5:1 G4:1 | B4:1 G4:1 E5:2 | C5:1 A4:.5 C5:.5 F5:1 E5:1 | C5:1 A4:1 E4:2 | D5:1 F5:1 A4:1 D5:1 | B4:1.5 A4:.5 G4:2 | A4:1 C5:1 F4:1 A4:1 | G4:4',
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
          { section: 'b', figure: 2, lead: 'first', pad: true },
          { section: 'a', figure: 1, lead: null, pad: true },
          { section: 'b', figure: 0, lead: 'second', pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: false },
          { section: 'a', figure: 2, lead: 'second', pad: true },
        ],
      ],
    },
    {
      name: 'over the docks',
      beat: 0.95,
      beats: 4,
      figures: ['0 1 2 3 4 3 2 1', '0 - 2 - 3 - 4 -'],
      sections: {
        a: {
          chords: 'Am9 Fmaj7 Cadd9 G6 Fmaj7 Em7',
          tune: 'A4:2 C5:1 E5:1 | C5:1 A4:3 | G4:1 E5:2 D5:1 | B4:2 D5:2 | A4:1 C5:2 F4:1 | G4:1 E4:3',
        },
        b: {
          chords: 'Dm9 Am9 Fmaj7 Cadd9 G6 Am9',
          tune: 'F4:1 A4:2 D5:1 | E5:2 C5:2 | A4:1 C5:1 F5:2 | E5:1 G4:3 | D5:1.5 B4:.5 G4:2 | A4:4',
        },
      },
      forms: [
        [
          { section: 'a', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'second', pad: true },
          { section: 'b', figure: 1, lead: 'first', pad: true },
          { section: 'a', figure: 0, lead: null, pad: true },
          { section: 'b', figure: 0, lead: 'second', pad: false },
        ],
        [
          { section: 'b', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 1, lead: 'first', pad: true },
          { section: 'b', figure: 0, lead: 'second', pad: true },
          { section: 'a', figure: 0, lead: null, pad: false },
          { section: 'a', figure: 1, lead: 'first', pad: true },
        ],
      ],
    },
  ],
  bed: { make: (rate) => wind(rate, 420), gain: 0.06 },
  nature: [
    { make: steam, every: [18, 42], gain: 0.05, rates: [0.85, 1, 1.15] },
    { make: gull, every: [30, 75], gain: 0.03, rates: [0.92, 1, 1.05] },
  ],
};
export default score;
