/**
 * The Ukrainian field: a bandura-like string and a sopilka-like pipe over soft strings; larks, tits, crickets and a warm wind.
 * Original tunes, not folk songs. White keys only: the game's own cues are in C major, so nothing clashes with them.
 */
import { cricket, lark, tit, wind } from '../nature.ts';
import type { Score } from './types.ts';

const score: Score = {
  chords: {
    Am: 'A2 E3 A3 C4 E4',
    G: 'G2 D3 G3 B3 D4',
    Em: 'E2 B2 G3 B3 E4',
    F: 'F2 C3 A3 C4 F4',
    C: 'C3 G3 C4 E4 G4',
    Dm: 'D3 A3 D4 F4 A4',
  },
  accompaniment: { kind: 'string', decay: 2.6, bright: 0.55, gain: 0.3 },
  first: { kind: 'pipe', harmonics: [1, 0.32, 0.12, 0.05], gain: 0.13 },
  second: { kind: 'string', decay: 3.2, bright: 0.75, gain: 0.42 },
  pad: { kind: 'pad', cutoff: 700, gain: 0.017 },
  pieces: [
    {
      name: 'steppe',
      beat: 0.8,
      beats: 3,
      figures: ['0 2 3 4 3 2', '0 - 2 3 - 2', '0 1 2 4 3 2'],
      sections: {
        a: {
          chords: 'Am Am G Em F C Dm Em',
          tune: 'E4:2 A4:1 | C5:1.5 B4:.5 A4:1 | B4:2 G4:1 | E4:3 | A4:1.5 B4:.5 C5:1 | G4:2 E4:1 | F4:1 E4:1 D4:1 | E4:3',
        },
        b: {
          chords: 'Am Am G Em F G Am Am',
          tune: 'E4:2 A4:1 | C5:1 D5:1 C5:1 | B4:2 D5:1 | B4:3 | A4:1.5 G4:.5 F4:1 | G4:1 A4:1 B4:1 | A4:3 | -:3',
        },
        c: {
          chords: 'C G Am F C G F G',
          tune: 'G4:1 C5:1 E5:1 | D5:2 B4:1 | C5:1.5 B4:.5 A4:1 | A4:2 F4:1 | E4:1 G4:1 C5:1 | B4:2 G4:1 | A4:1 G4:1 F4:1 | G4:3',
        },
      },
      forms: [
        [
          { section: 'b', figure: 1, lead: null, pad: false },
          { section: 'a', figure: 0, lead: 'second', pad: false },
          { section: 'b', figure: 0, lead: 'second', pad: true },
          { section: 'c', figure: 2, lead: 'first', pad: true },
          { section: 'a', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: true },
          { section: 'b', figure: 1, lead: 'second', pad: false },
        ],
        [
          { section: 'c', figure: 1, lead: null, pad: true },
          { section: 'c', figure: 0, lead: 'second', pad: false },
          { section: 'a', figure: 2, lead: 'first', pad: true },
          { section: 'b', figure: 0, lead: 'first', pad: true },
          { section: 'c', figure: 1, lead: null, pad: false },
          { section: 'b', figure: 1, lead: 'second', pad: true },
        ],
      ],
    },
    {
      name: 'highland',
      beat: 0.86,
      beats: 4,
      figures: ['0 - 2 - 3 - 2 -', '0 1 2 3 4 3 2 1'],
      sections: {
        a: {
          chords: 'Dm C Dm Am F C G Dm',
          tune: 'D4:1 A4:2 G4:1 | E4:1 G4:1 E4:2 | F4:1 A4:1 D5:2 | C5:1.5 B4:.5 A4:2 | -:1 A4:1 C5:1 A4:1 | G4:2 E4:2 | G4:1 B4:1 A4:1 G4:1 | D4:3 -:1',
        },
        b: {
          chords: 'F C Dm Am F G Dm Dm',
          tune: 'C5:1.5 A4:.5 F4:2 | G4:1 C5:1 E5:2 | D5:1.5 C5:.5 A4:2 | C5:1 B4:1 A4:2 | F4:1 A4:1 C5:2 | B4:1 D5:1 B4:1 G4:1 | A4:4 | -:4',
        },
      },
      forms: [
        [
          { section: 'a', figure: 0, lead: 'first', pad: true },
          { section: 'b', figure: 1, lead: 'second', pad: false },
          { section: 'b', figure: 0, lead: null, pad: true },
          { section: 'a', figure: 1, lead: 'first', pad: true },
        ],
        [
          { section: 'b', figure: 0, lead: null, pad: true },
          { section: 'b', figure: 0, lead: 'first', pad: true },
          { section: 'a', figure: 1, lead: 'second', pad: false },
          { section: 'a', figure: 0, lead: null, pad: true },
          { section: 'b', figure: 1, lead: 'second', pad: true },
        ],
      ],
    },
    {
      name: 'evening',
      beat: 0.84,
      beats: 3,
      figures: ['0 2 3', '0 - 2 4 3 2'],
      sections: {
        a: {
          chords: 'C Am F G C Am G C',
          tune: 'E4:2 G4:1 | C5:2 A4:1 | A4:1 G4:1 F4:1 | D4:3 | E4:2 G4:1 | C5:2 E5:1 | D5:1 C5:1 B4:1 | C5:3',
        },
        b: {
          chords: 'Am Em F C Dm Am G G',
          tune: 'A4:1 C5:1 E5:1 | D5:2 B4:1 | C5:1 A4:1 F4:1 | G4:3 | F4:1 A4:1 D5:1 | C5:2 A4:1 | B4:1 A4:1 B4:1 | G4:3',
        },
      },
      forms: [
        [
          { section: 'a', figure: 0, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'second', pad: true },
          { section: 'b', figure: 1, lead: 'second', pad: false },
          { section: 'b', figure: 0, lead: null, pad: true },
          { section: 'a', figure: 1, lead: 'first', pad: true },
          { section: 'a', figure: 0, lead: 'second', pad: true },
        ],
        [
          { section: 'b', figure: 0, lead: null, pad: false },
          { section: 'b', figure: 1, lead: 'first', pad: true },
          { section: 'a', figure: 0, lead: 'second', pad: true },
          { section: 'a', figure: 1, lead: null, pad: true },
          { section: 'b', figure: 1, lead: 'second', pad: false },
          { section: 'a', figure: 0, lead: 'first', pad: true },
        ],
      ],
    },
  ],
  bed: { make: (rate) => wind(rate, 420), gain: 0.085 },
  nature: [
    { make: lark, every: [14, 34], gain: 0.075, rates: [0.92, 1, 1.07] },
    { make: tit, every: [18, 45], gain: 0.06, rates: [0.95, 1, 1.04] },
    { make: cricket, every: [25, 60], gain: 0.03, rates: [0.97, 1, 1.05] },
  ],
};
export default score;
