/**
 * The island's label density (plan I-L2: «Ціни / Назви / Чисто»), kept on the device. One store per page, so the
 * toggle next to the camera buttons and the board stay in step without going through the match screen.
 */
import { useSyncExternalStore } from 'react';
import { deviceStorage } from '../app/storage.ts';
import type { LabelMode } from './labels.ts';

const KEY = 'rl.boardLabels';
const MODES: readonly LabelMode[] = ['prices', 'names', 'clean'];

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : deviceStorage();
  } catch {
    return null;
  }
}

function read(): LabelMode {
  const v = storage()?.getItem(KEY);
  return MODES.find((m) => m === v) ?? 'prices';
}

let mode: LabelMode | null = null;
const listeners = new Set<(m: LabelMode) => void>();

export function labelMode(): LabelMode {
  mode ??= read();
  return mode;
}

export function setLabelMode(next: LabelMode): void {
  if (next === labelMode()) return;
  mode = next;
  try {
    storage()?.setItem(KEY, next);
  } catch {
    // A full or blocked storage keeps the choice for this page only.
  }
  for (const l of listeners) l(next);
}

/** Calls `listener` on every change; returns the unsubscribe. */
export function onLabelMode(listener: (m: LabelMode) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React: the current density, re-rendering on a change. */
export function useLabelMode(): LabelMode {
  return useSyncExternalStore(onLabelMode, labelMode, () => 'prices');
}
