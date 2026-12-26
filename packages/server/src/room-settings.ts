/**
 * Host settings of a waiting room (spec §12 «Налаштування кімнати», D122, D143, Р4-К3, Р6-К5; #68). Pure model:
 * the host's explicit values are kept apart from the automatic «Навчальний темп», so the learning values come and go
 * with newcomers while the host's own edits stay (D143).
 */
import type { RoomSettingsInput } from '@rollisle/protocol';

/** A host edit as the schema parses it (absent keys may come as undefined). */
export type SettingsPatch = {
  readonly [K in keyof RoomSettingsInput]?: RoomSettingsInput[K] | undefined;
};
import { resolveHost, type HostSettings } from './deal.ts';

export type SettingsRefusal = 'INVALID_MESSAGE';

export class RoomSettingsModel {
  private seats: number;
  /** Only what the host set; unset = default (learning default while learning is on). */
  private intent: Partial<RoomSettingsInput>;

  constructor(seats: number, initial: HostSettings = {}) {
    this.seats = seats;
    const intent: Partial<RoomSettingsInput> = {};
    if (initial.limitMin !== undefined) intent.limitMin = initial.limitMin;
    if (initial.stepSec !== undefined) intent.stepSec = initial.stepSec;
    if (initial.reserveSec !== undefined) intent.reserveSec = initial.reserveSec;
    if (initial.calmPace !== undefined) intent.calmPace = initial.calmPace;
    this.intent = intent;
  }

  /**
   * A host edit (already schema-checked). «Без таймерів» is refused unless exactly one person is in the room
   * (Р6-К5); the edit is all or nothing.
   */
  apply(patch: SettingsPatch, people: number): SettingsRefusal | null {
    if (patch.noTimers === true && people !== 1) return 'INVALID_MESSAGE';
    const next: Partial<RoomSettingsInput> = { ...this.intent };
    for (const [k, v] of Object.entries(patch) as [keyof RoomSettingsInput, never][]) {
      if (v !== undefined) next[k] = v;
    }
    this.intent = next;
    return null;
  }

  /** Scenario audit r2 group 1 M-4: the waiting room got another number of seats (defaults follow it, D122). */
  resize(seats: number): void {
    this.seats = seats;
  }

  /** What the host has set so far, to tell a change from a repeat (`MatchRoom.onHost`). */
  intentKey(): string {
    return JSON.stringify(this.intent);
  }

  /** Р4-К3: on by itself while a newcomer is in the room, unless the host switched it explicitly (D143). */
  learningAuto(newcomer: boolean): boolean {
    return this.intent.learningPace === undefined && newcomer;
  }

  /** The settings the match would start with now; «Без таймерів» lapses when a second person joins. */
  host(newcomer: boolean, people: number): HostSettings {
    return {
      ...this.intent,
      learningPace: this.intent.learningPace ?? newcomer,
      noTimers: this.intent.noTimers === true && people === 1,
    };
  }

  /** Effective values for the `lobby` message. */
  effective(newcomer: boolean, people: number): RoomSettingsInput {
    const host = this.host(newcomer, people);
    return {
      ...resolveHost(this.seats, host),
      calmPace: host.calmPace === true,
      learningPace: host.learningPace === true,
      noTimers: host.noTimers === true,
    };
  }
}
