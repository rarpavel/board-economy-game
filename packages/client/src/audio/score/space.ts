/**
 * The far colony (skin.space): glass bars, a breathy pipe and muted strings over wide open chords, mostly in C Ionian,
 * G Mixolydian and A Aeolian; between the pieces the hum of the domes, a small robot and a shooting star. Original tunes.
 * White keys only, as in ua.ts: the game's cues are in C major.
 */
import { robot, shootingStar, wind } from '../nature.ts';
import type { Score } from './types.ts';

const score: Score = {
  chords: {
    Cadd9: 'C3 G3 D4 E4 G4',
    Gsus: 'G2 D3 A3 C4 D4',
    G6: 'G2 D3 B3 E4 G4',
    Am11: 'A2 E3 C4 D4 G4',
    Fmaj9: 'F2 C3 G3 A3 E4',
    Em7: 'E2 B2 G3 D4 E4',
    Dm11: 'D3 A3 C4 F4 G4',
    Fg: 'G2 C3 F3 A3 E4',
  },
  accompaniment: { kind: 'string', decay: 3.4, bright: 0.12, gain: 0.34 },
  first: {
    kind: 'bar',
    partials: [
      [1, 1, 3.4],
      [2, 0.22, 1.8],
      [5.4, 0.05, 0.4],
    ],
    gain: 0.17,
  },
  second: { kind: 'pipe', harmonics: [1, 0.04, 0.09], gain: 0.085 },
  pad: { kind: 'pad', cutoff: 620, gain: 0.024 },
  pieces: [
    {
      name: 'two moons',
      beat: 0.8,
      beats: 4,
      figures: ['0 - 1 - 2 - 4 -', '0 1 2 3 4 3 2 1', '0 - - - 2 - 3 -'],
      sections: {
        a: {
          chords: 'Cadd9 Gsus Am11 Fmaj9 Cadd9 Em7 Fmaj9 Gsus',
          tune: 'G4:2 E5:2 | D5:3 A4:1 | C5:1.5 B4:.5 G4:2 | A4:3 -:1 | G4:1 C5:1 G5:2 | E5:1 D5:1 B4:2 | C5:2 A4:1 E4:1 | D4:3 -:1',
        },
        b: {
          chords: 'Am11 Em7 Fmaj9 Cadd9 Dm11 Am11 Fg G6',
          tune: 'E5:2 C5:1 A4:1 | B4:3 G4:1 | A4:1 C5:1 E5:2 | G5:1 E5:1 D5:2 | F5:2 D5:1 C5:1 | E5:1.5 D5:.5 A4:2 | C5:1 A4:1 F4:2 | G4:3 -:1',
        },
      },
      forms: [
        [
          { section: 'a', figure: 2, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: true },
          { section: 'b', figure: 1, lead: 'second', pad: true },
          { section: 'a', figure: 0, lead: 'second', pad: false },
          { section: 'b', figure: 2, lead: 'first', pad: true },
        ],
        [
          { section: 'b', figure: 2, lead: null, pad: true },
          { section: 'a', figure: 1, lead: 'second', pad: true },
          { section: 'b', figure: 0, lead: 'first', pad: true },
          { section: 'b', figure: 1, lead: null, pad: false },
          { section: 'a', figure: 2, lead: 'first', pad: true },
        ],
      ],
    },
    {
      name: 'rover out',
      beat: 0.66,
      beats: 4,
      figures: ['0 - 2 3 - 2 4 -', '0 2 1 3 2 4 3 2', '0 - - 2 - - 3 -'],
      sections: {
        a: {
          chords: 'G6 Fmaj9 Cadd9 G6 G6 Fmaj9 Am11 Gsus',
          tune: 'D5:1 B4:1 G4:1 B4:1 | C5:1.5 A4:.5 E4:2 | G4:1 E5:1 D5:1 C5:1 | B4:3 -:1 | D5:1 G5:1 E5:1 D5:1 | C5:1 E5:1 A4:2 | E5:.5 D5:.5 C5:1 G4:1 C5:1 | D5:3 -:1',
        },
        b: {
          chords: 'Em7 Am11 Dm11 G6 Em7 Am11 Fmaj9 Gsus',
          tune: 'G4:1 B4:1 E5:2 | D5:1 C5:1 A4:2 | F4:1 A4:1 D5:1 F5:1 | E5:2 B4:2 | G5:1 E5:1 B4:2 | C5:1.5 D5:.5 E5:2 | A4:1 C5:1 G4:1 E4:1 | G4:3 -:1',
        },
      },
      forms: [
        [
          { section: 'a', figure: 2, lead: null, pad: false },
          { section: 'a', figure: 0, lead: 'first', pad: true },
          { section: 'b', figure: 1, lead: 'second', pad: true },
          { section: 'a', figure: 0, lead: null, pad: true },
          { section: 'b', figure: 2, lead: 'first', pad: true },
          { section: 'a', figure: 1, lead: 'second', pad: false },
        ],
        [
          { section: 'b', figure: 0, lead: null, pad: true },
          { section: 'b', figure: 2, lead: 'second', pad: true },
          { section: 'a', figure: 1, lead: 'first', pad: false },
          { section: 'b', figure: 0, lead: 'first', pad: true },
          { section: 'a', figure: 2, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'second', pad: true },
        ],
      ],
    },
    {
      name: 'hanging gardens',
      beat: 0.92,
      beats: 3,
      figures: ['0 1 2 3 4 2', '0 - 2 - 3 -'],
      sections: {
        a: {
          chords: 'Fmaj9 Cadd9 Dm11 Am11 Fmaj9 Em7 Fg Cadd9',
          tune: 'A4:2 G4:1 | E5:2 D5:1 | C5:1 A4:1 F4:1 | G4:3 | A4:1 C5:1 E5:1 | D5:2 B4:1 | A4:1 F4:1 A4:1 | G4:2 -:1',
        },
        b: {
          chords: 'Am11 Fmaj9 Cadd9 Em7 Dm11 Fmaj9 Gsus Cadd9',
          tune: 'E5:3 | C5:1 E5:1 G5:1 | E5:2 C5:1 | B4:2 G4:1 | A4:1 D5:1 F5:1 | E5:2 A4:1 | C5:1 D5:1 A4:1 | C5:2 -:1',
        },
      },
      forms: [
        [
          { section: 'a', figure: 1, lead: null, pad: true },
          { section: 'a', figure: 0, lead: 'second', pad: true },
          { section: 'b', figure: 1, lead: 'first', pad: true },
          { section: 'a', figure: 1, lead: 'first', pad: false },
          { section: 'b', figure: 0, lead: 'second', pad: true },
        ],
        [
          { section: 'b', figure: 0, lead: null, pad: true },
          { section: 'b', figure: 1, lead: 'second', pad: true },
          { section: 'a', figure: 0, lead: 'first', pad: true },
          { section: 'b', figure: 1, lead: null, pad: false },
          { section: 'a', figure: 0, lead: 'second', pad: true },
        ],
      ],
    },
  ],
  bed: { make: (rate) => wind(rate, 260), gain: 0.07 },
  nature: [
    { make: robot, every: [22, 55], gain: 0.035, rates: [0.9, 1, 1.12] },
    { make: shootingStar, every: [30, 75], gain: 0.04, rates: [0.92, 1, 1.08] },
  ],
};
export default score;
