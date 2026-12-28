/**
 * The Rollisle island: a nylon-like string, a wooden marimba and a kalimba over soft strings; gulls, small shore birds,
 * waves on the sand and a sea wind. Original tunes. White keys only, as in ua.ts: the game's cues are in C major.
 */
import { gull, peep, surf, wind } from '../nature.ts';
import type { Score } from './types.ts';

const score: Score = {
  chords: {
    Cmaj7: 'C3 G3 B3 E4 G4',
    Cadd9: 'C3 G3 D4 E4 G4',
    Am7: 'A2 E3 G3 C4 E4',
    Fmaj7: 'F2 C3 A3 C4 E4',
    Fadd9: 'F2 C3 A3 C4 G4',
    G6: 'G2 D3 B3 D4 E4',
    Gsus: 'G2 D3 C4 D4 G4',
    Dm7: 'D3 A3 C4 F4 A4',
    Em7: 'E2 B2 G3 B3 D4',
  },
  accompaniment: { kind: 'string', decay: 1.7, bright: 0.25, gain: 0.36 },
  first: {
    kind: 'bar',
    partials: [
      [1, 1, 1.3],
      [3.93, 0.22, 0.35],
      [9.5, 0.06, 0.12],
    ],
    gain: 0.24,
  },
  second: {
    kind: 'bar',
    partials: [
      [1, 1, 2.4],
      [2, 0.12, 1.2],
      [5.4, 0.1, 0.25],
    ],
    gain: 0.2,
  },
  pad: { kind: 'pad', cutoff: 650, gain: 0.017 },
  pieces: [
    {
      name: 'breeze',
      beat: 0.64,
      beats: 4,
      figures: ['0 - 2 3 - 4 3 -', '0 2 - 3 4 - 3 2', '0 - - 3 - - 2 -'],
      sections: {
        a: {
          chords: 'Cmaj7 Am7 Fmaj7 G6 Cmaj7 Em7 Fmaj7 G6',
          tune: 'G4:1 E5:1.5 D5:.5 C5:1 | B4:.5 C5:1.5 A4:2 | A4:1 C5:1 E5:1 D5:1 | D5:1.5 B4:.5 G4:2 | G4:1 E5:1.5 D5:.5 C5:1 | B4:1 D5:1 G4:2 | A4:.5 B4:.5 C5:1 A4:1 F4:1 | G4:3 -:1',
        },
        b: {
          chords: 'Fmaj7 Em7 Dm7 Cmaj7 Fmaj7 Em7 Dm7 Gsus',
          tune: '-:1 A4:.5 C5:.5 E5:2 | -:1 G4:.5 B4:.5 D5:2 | -:1 F4:.5 A4:.5 C5:2 | B4:1 G4:3 | -:1 A4:.5 C5:.5 F5:2 | E5:1 D5:1 B4:2 | A4:1 C5:1 A4:1 F4:1 | G4:4',
        },
      },
      forms: [
        [
          { section: 'a', figure: 2, lead: null, pad: false },
          { section: 'a', figure: 0, lead: 'first', pad: false },
          { section: 'b', figure: 1, lead: 'second', pad: true },
          { section: 'a', figure: 0, lead: null, pad: true },
          { section: 'b', figure: 2, lead: 'first', pad: true },
          { section: 'a', figure: 1, lead: 'second', pad: false },
        ],
        [
          { section: 'b', figure: 2, lead: null, pad: true },
          { section: 'b', figure: 0, lead: 'second', pad: false },
          { section: 'a', figure: 1, lead: 'second', pad: true },
          { section: 'b', figure: 2, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: true },
        ],
      ],
    },
    {
      name: 'lagoon',
      beat: 0.88,
      beats: 3,
      figures: ['0 2 3 4 3 2', '0 - 3 - 2 -'],
      sections: {
        a: {
          chords: 'Fmaj7 G6 Fmaj7 Em7 Am7 Dm7 Fmaj7 Fmaj7',
          tune: 'A4:2 B4:1 | D5:3 | C5:2 A4:1 | G4:3 | E4:1 A4:1 C5:1 | A4:2 F4:1 | G4:1 A4:1 C5:1 | A4:3',
        },
        b: {
          chords: 'Am7 Em7 Fmaj7 Cmaj7 Dm7 Em7 Fmaj7 G6',
          tune: 'C5:2 E5:1 | D5:2 B4:1 | C5:1 A4:2 | G4:3 | F4:1 A4:1 C5:1 | B4:2 G4:1 | A4:1 C5:1 E5:1 | D5:3',
        },
      },
      forms: [
        [
          { section: 'a', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'second', pad: true },
          { section: 'b', figure: 1, lead: 'second', pad: true },
          { section: 'b', figure: 0, lead: null, pad: false },
          { section: 'a', figure: 0, lead: 'first', pad: true },
        ],
        [
          { section: 'b', figure: 1, lead: 'second', pad: true },
          { section: 'a', figure: 0, lead: null, pad: true },
          { section: 'a', figure: 1, lead: 'first', pad: false },
          { section: 'b', figure: 0, lead: 'second', pad: true },
          { section: 'a', figure: 1, lead: 'second', pad: true },
        ],
      ],
    },
    {
      name: 'beacon',
      beat: 0.76,
      beats: 4,
      figures: ['0 - 2 - 4 - 3 -', '0 1 2 3 4 3 2 3'],
      sections: {
        a: {
          chords: 'G6 Fadd9 Cadd9 G6 G6 Fadd9 Cadd9 Gsus',
          tune: 'B4:1.5 D5:.5 B4:2 | C5:1 A4:1 F4:2 | G4:1 C5:1 E5:1 D5:1 | D5:1 B4:3 | B4:1.5 D5:.5 G5:2 | F5:1 C5:1 A4:2 | G4:1 E4:1 C5:1 G4:1 | G4:4',
        },
        b: {
          chords: 'Em7 Cmaj7 Dm7 Am7 Em7 Cmaj7 Fadd9 Gsus',
          tune: 'E4:1 G4:1 B4:2 | C5:1 B4:1 G4:2 | A4:1 D5:1 F5:1 D5:1 | C5:1 A4:3 | G4:1 B4:1 D5:2 | E5:1 C5:1 G4:2 | A4:1 C5:1 A4:1 G4:1 | G4:4',
        },
      },
      forms: [
        [
          { section: 'a', figure: 0, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'second', pad: true },
          { section: 'b', figure: 1, lead: 'first', pad: false },
          { section: 'a', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: true },
        ],
        [
          { section: 'b', figure: 0, lead: null, pad: false },
          { section: 'b', figure: 0, lead: 'second', pad: true },
          { section: 'a', figure: 1, lead: 'first', pad: true },
          { section: 'b', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'second', pad: false },
        ],
      ],
    },
  ],
  bed: { make: (rate) => wind(rate, 620), gain: 0.07 },
  nature: [
    { make: surf, every: [9, 20], gain: 0.16, rates: [0.85, 1, 1.1] },
    { make: gull, every: [22, 55], gain: 0.07, rates: [0.9, 1, 1.08] },
    { make: peep, every: [20, 50], gain: 0.05, rates: [0.94, 1, 1.06] },
  ],
};
export default score;
