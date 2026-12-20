/**
 * «Розмір тексту» (issue 107 decision 1, UX v2 §4.4, WCAG 1.4.4): 100–200 % in 10 % steps, kept on the device. It sets
 * `--text-scale` on the root, which multiplies the root font size (all UI type is in rem); the browser's own zoom and
 * default font size multiply on top. From 150 % the root carries `data-text-large` for the D172 rules.
 */
import { useSyncExternalStore } from 'react';
import { deviceStorage } from '../app/storage.ts';

const KEY = 'rl.textScale';
export const TEXT_SCALE_MIN = 100;
export const TEXT_SCALE_MAX = 200;
export const TEXT_SCALE_STEP = 10;
/** From this scale the avatar row, cards and button pairs follow the large-text rules (D172). */
export const TEXT_LARGE_FROM = 150;
const listeners = new Set<() => void>();

/** A stored value as a whole step in range; anything else is 100. */
export function clampTextScale(value: number): number {
  if (!Number.isFinite(value)) return TEXT_SCALE_MIN;
  const step = Math.round(value / TEXT_SCALE_STEP) * TEXT_SCALE_STEP;
  return Math.min(TEXT_SCALE_MAX, Math.max(TEXT_SCALE_MIN, step));
}

export function textScale(storage: Pick<Storage, 'getItem'> = deviceStorage()): number {
  try {
    const raw = storage.getItem(KEY);
    return raw === null ? TEXT_SCALE_MIN : clampTextScale(Number(raw));
  } catch {
    return TEXT_SCALE_MIN;
  }
}

/** Puts the scale on `<html>`: the CSS variable and, from 150 %, `data-text-large`. */
export function applyTextScale(percent: number, root: HTMLElement): void {
  const scale = clampTextScale(percent);
  root.style.setProperty('--text-scale', String(scale / 100));
  if (scale >= TEXT_LARGE_FROM) root.dataset['textLarge'] = '';
  else delete root.dataset['textLarge'];
}

export function setTextScale(
  percent: number,
  storage: Pick<Storage, 'setItem'> = deviceStorage(),
): void {
  try {
    storage.setItem(KEY, String(clampTextScale(percent)));
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  for (const l of listeners) l();
}

/** Called on every change in this tab and, through the `storage` event, in another one. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent): void => {
    if (e.key === KEY) listener();
  };
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
  };
}

/** The setting, kept current while the component is mounted. */
export function useTextScale(): number {
  return useSyncExternalStore(subscribe, () => textScale());
}
