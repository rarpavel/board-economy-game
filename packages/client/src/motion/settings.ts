/**
 * Animation settings (#89, spec D17, D32, D171, D173; UX v2 §2 «Режими анімації», §4.4): one list «Як у системі ·
 * Звичайні · Швидкі · Менше руху · Без анімацій» and «Режим економії: авто / увімк / вимк». Stored on the device until
 * accounts (issue 109). With no explicit choice the mode follows the system reduced-motion setting live. Timers never change
 * with the mode: they come from the server (D154).
 */
import { useSyncExternalStore } from 'react';
import { deviceStorage } from '../app/storage.ts';
import type { MotionMode } from './timing.ts';

export type MotionChoice = 'system' | MotionMode;
export type EconomyChoice = 'auto' | 'on' | 'off';

export const MOTION_CHOICES: readonly MotionChoice[] = [
  'system',
  'normal',
  'fast',
  'reduced',
  'none',
];
export const ECONOMY_CHOICES: readonly EconomyChoice[] = ['auto', 'on', 'off'];

export const MOTION_KEY = 'rl.motion';
export const ECONOMY_KEY = 'rl.economy';

/** Stored choice × system setting → the mode (decision 2: an explicit choice wins, otherwise the system). */
export function resolveMode(choice: MotionChoice, systemReduced: boolean): MotionMode {
  if (choice !== 'system') return choice;
  return systemReduced ? 'reduced' : 'normal';
}

/** What makes economy mode on (D32): the manual switch, or in «авто» a low battery or the data saver. */
export interface PowerHints {
  readonly batteryLow: boolean;
  readonly saveData: boolean;
}

export function resolveEconomy(choice: EconomyChoice, hints: PowerHints): boolean {
  if (choice !== 'auto') return choice === 'on';
  return hints.batteryLow || hints.saveData;
}

/** Battery level below which «авто» turns economy on (D32). */
export const LOW_BATTERY = 0.2;

export interface MotionSettings {
  readonly choice: MotionChoice;
  readonly economyChoice: EconomyChoice;
  readonly mode: MotionMode;
  readonly economy: boolean;
}

/** Browser access the store needs; tests pass fakes. */
export interface MotionEnv {
  readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** `prefers-reduced-motion: reduce` media query, live. */
  readonly reducedQuery: Pick<MediaQueryList, 'matches' | 'addEventListener'> | null;
  readonly power: () => Promise<PowerHints>;
}

const isChoice = (v: string | null): v is MotionChoice =>
  v !== null && (MOTION_CHOICES as readonly string[]).includes(v);
const isEconomy = (v: string | null): v is EconomyChoice =>
  v !== null && (ECONOMY_CHOICES as readonly string[]).includes(v);

export class MotionStore {
  private readonly env: MotionEnv;
  private readonly listeners = new Set<() => void>();
  private hints: PowerHints = { batteryLow: false, saveData: false };
  private snapshot: MotionSettings;

  constructor(env: MotionEnv) {
    this.env = env;
    this.snapshot = this.compute();
    env.reducedQuery?.addEventListener('change', () => this.refresh());
    void env.power().then(
      (h) => {
        this.hints = h;
        this.refresh();
      },
      () => undefined,
    );
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly get = (): MotionSettings => this.snapshot;

  /** Saved only when the player presses a choice (prototype: never on load). */
  setChoice(choice: MotionChoice): void {
    this.env.storage?.setItem(MOTION_KEY, choice);
    this.refresh();
  }

  setEconomy(choice: EconomyChoice): void {
    this.env.storage?.setItem(ECONOMY_KEY, choice);
    this.refresh();
  }

  /** Power hints changed (battery level events). */
  setHints(hints: PowerHints): void {
    this.hints = hints;
    this.refresh();
  }

  private compute(): MotionSettings {
    const stored = this.env.storage?.getItem(MOTION_KEY) ?? null;
    const storedEconomy = this.env.storage?.getItem(ECONOMY_KEY) ?? null;
    const choice: MotionChoice = isChoice(stored) ? stored : 'system';
    const economyChoice: EconomyChoice = isEconomy(storedEconomy) ? storedEconomy : 'auto';
    return {
      choice,
      economyChoice,
      mode: resolveMode(choice, this.env.reducedQuery?.matches ?? false),
      economy: resolveEconomy(economyChoice, this.hints),
    };
  }

  private refresh(): void {
    const next = this.compute();
    const s = this.snapshot;
    if (
      next.choice === s.choice &&
      next.economyChoice === s.economyChoice &&
      next.mode === s.mode &&
      next.economy === s.economy
    )
      return;
    this.snapshot = next;
    for (const l of this.listeners) l();
  }
}

interface BatteryLike {
  readonly level: number;
  readonly charging: boolean;
  addEventListener(type: 'levelchange' | 'chargingchange', l: () => void): void;
}

/** `navigator.getBattery` (missing in Safari and Firefox: the manual switch and `saveData` cover them) and `saveData`. */
async function browserPower(onChange: (h: PowerHints) => void): Promise<PowerHints> {
  const nav = navigator as Navigator & {
    readonly getBattery?: () => Promise<BatteryLike>;
    readonly connection?: { readonly saveData?: boolean };
  };
  const saveData = nav.connection?.saveData === true;
  if (nav.getBattery === undefined) return { batteryLow: false, saveData };
  let battery: BatteryLike;
  try {
    battery = await nav.getBattery();
  } catch {
    // Blocked by a permissions policy: the data saver hint still counts.
    return { batteryLow: false, saveData };
  }
  const read = (): PowerHints => ({
    batteryLow: !battery.charging && battery.level < LOW_BATTERY,
    saveData,
  });
  battery.addEventListener('levelchange', () => onChange(read()));
  battery.addEventListener('chargingchange', () => onChange(read()));
  return read();
}

let store: MotionStore | null = null;

/** The device's settings store (one per page). */
export function motionStore(): MotionStore {
  if (store !== null) return store;
  const storage = (() => {
    try {
      return deviceStorage();
    } catch {
      return null;
    }
  })();
  const s: MotionStore = new MotionStore({
    storage,
    reducedQuery:
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null,
    power: () => browserPower((h) => s.setHints(h)),
  });
  store = s;
  return s;
}

/** React: the current settings, re-rendering on any change (Settings and the match menu show the same value). */
export function useMotionSettings(): MotionSettings {
  const s = motionStore();
  return useSyncExternalStore(s.subscribe, s.get);
}
