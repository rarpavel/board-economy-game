/**
 * A skin's soundtrack as data (spec §25 З580): short pieces written as notes and the nature sounds between and under
 * them. Everything is played by code (soundtrack.ts, nature.ts): no audio file, no licence row, a few kB.
 * How to add one for a new skin: README.md next to this file.
 */

/** How one instrument sounds. `gain` is its peak in the mix, 0–1. */
export type Voice =
  /** A plucked string: `decay` = seconds to −60 dB at A3, `bright` 0–1 (nylon … steel). */
  | {
      readonly kind: 'string';
      readonly decay: number;
      readonly bright: number;
      readonly gain: number;
    }
  /** A struck bar (marimba, kalimba): partials as [ratio to the note, level, seconds to −60 dB]. */
  | {
      readonly kind: 'bar';
      readonly partials: readonly (readonly [number, number, number])[];
      readonly gain: number;
    }
  /** A pipe: levels of its harmonics from the first one, with a slow vibrato. */
  | { readonly kind: 'pipe'; readonly harmonics: readonly number[]; readonly gain: number }
  /** Soft held strings under a chord, everything above `cutoff` Hz taken off. */
  | { readonly kind: 'pad'; readonly cutoff: number; readonly gain: number };

export interface Section {
  /** One chord name (a key of `Score.chords`) per bar. */
  readonly chords: string;
  /** The tune: `A4:1.5` = pitch and beats, `-:1` = a rest; `|` only helps the eye. As long as the chords. */
  readonly tune: string;
}

/** One pass of a section: which accompaniment, who plays the tune (null = nobody), and the pad under it. */
export interface Pass {
  readonly section: string;
  /** Index in `Piece.figures`. */
  readonly figure: number;
  readonly lead: 'first' | 'second' | null;
  readonly pad: boolean;
}

export interface Piece {
  readonly name: string;
  /** Seconds per beat and beats per bar. */
  readonly beat: number;
  readonly beats: number;
  /** Accompaniment figures for one bar: indices of the chord's notes at even steps, `-` = nothing. */
  readonly figures: readonly string[];
  readonly sections: Readonly<Record<string, Section>>;
  /** Arrangements of the piece; each return of it takes the next one, so it is not heard twice the same in a row. */
  readonly forms: readonly (readonly Pass[])[];
}

/** One sound of nature, heard now and then. */
export interface NatureSound {
  /** Mono samples within −1…1; called once per page. */
  readonly make: (sampleRate: number) => Float32Array<ArrayBuffer>;
  /** Shortest and longest silence between two of them, in seconds. */
  readonly every: readonly [number, number];
  readonly gain: number;
  /** Playback speeds to choose from, so two birds are not the same bird. */
  readonly rates: readonly number[];
}

export interface Score {
  /** Chord name → its notes from the bass up, e.g. `A2 E3 A3 C4 E4`. */
  readonly chords: Readonly<Record<string, string>>;
  readonly accompaniment: Voice;
  readonly first: Voice;
  readonly second: Voice;
  readonly pad: Voice;
  readonly pieces: readonly Piece[];
  /** A quiet loop under everything (the wind). */
  readonly bed: {
    readonly make: (sampleRate: number) => Float32Array<ArrayBuffer>;
    readonly gain: number;
  };
  readonly nature: readonly NatureSound[];
}
