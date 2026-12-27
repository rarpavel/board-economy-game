/**
 * Sound settings (#91 decision 6, UX v2 §4.4): music and effects volume 0–100 in steps of 10, sound on/off and
 * vibration, stored on the device (`rl.audio`) until accounts (issue 109). Defaults: effects 80, music 50, on.
 */
import { deviceStorage } from '../app/storage.ts';
import { useSyncExternalStore } from 'react';
import { DEFAULT_SOUND, type SoundSettings } from './engine.ts';

export const AUDIO_KEY = 'rl.audio';
export const VOLUME_STEP = 10;

const clampVolume = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.min(100, Math.max(0, Math.round(v / VOLUME_STEP) * VOLUME_STEP))
    : fallback;

/** Stored JSON → settings; anything unreadable falls back to the defaults field by field. */
export function parseSound(raw: string | null): SoundSettings {
  let v: Record<string, unknown> = {};
  try {
    const parsed: unknown = raw === null ? {} : JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) v = parsed as Record<string, unknown>;
  } catch {
    v = {};
  }
  return {
    music: clampVolume(v['music'], DEFAULT_SOUND.music),
    effects: clampVolume(v['effects'], DEFAULT_SOUND.effects),
    on: typeof v['on'] === 'boolean' ? v['on'] : DEFAULT_SOUND.on,
    vibration: typeof v['vibration'] === 'boolean' ? v['vibration'] : DEFAULT_SOUND.vibration,
  };
}

export class SoundStore {
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  private value: SoundSettings;
  private readonly listeners = new Set<() => void>();

  constructor(storage: Pick<Storage, 'getItem' | 'setItem'> | null) {
    this.storage = storage;
    this.value = parseSound(storage?.getItem(AUDIO_KEY) ?? null);
  }

  readonly get = (): SoundSettings => this.value;

  readonly subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  /** Saved only when the player changes something. */
  set(patch: Partial<SoundSettings>): void {
    this.value = parseSound(JSON.stringify({ ...this.value, ...patch }));
    this.storage?.setItem(AUDIO_KEY, JSON.stringify(this.value));
    for (const l of this.listeners) l();
  }

  /** One «−» or «+» press. */
  step(bus: 'music' | 'effects', dir: -1 | 1): void {
    this.set({ [bus]: this.value[bus] + dir * VOLUME_STEP });
  }
}

let store: SoundStore | null = null;

export function soundStore(): SoundStore {
  if (store !== null) return store;
  // Compat audit r3 L2 (З333): a full or blocked storage keeps the change in the page instead of refusing it.
  store = new SoundStore(deviceStorage());
  return store;
}

export function useSoundSettings(): SoundSettings {
  const s = soundStore();
  return useSyncExternalStore(s.subscribe, s.get);
}
