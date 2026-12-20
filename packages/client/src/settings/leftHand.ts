/**
 * «Для лівої руки» (issue 104 decision 2, D30): the panel and the main button move to the left. Off by default, kept
 * on the device; issue 107 uses the same switch for portrait. The match reads it live, so a change applies at once.
 */
import { useSyncExternalStore } from 'react';
import { deviceStorage } from '../app/storage.ts';

const KEY = 'rl.leftHand';
const listeners = new Set<() => void>();

export function leftHandOn(storage: Pick<Storage, 'getItem'> = deviceStorage()): boolean {
  try {
    return storage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setLeftHand(
  on: boolean,
  storage: Pick<Storage, 'setItem'> = deviceStorage(),
): void {
  try {
    storage.setItem(KEY, on ? '1' : '0');
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The setting, kept current while the component is mounted. */
export function useLeftHand(): boolean {
  return useSyncExternalStore(subscribe, () => leftHandOn());
}
