/**
 * Single-key shortcuts B «Будувати» and T «Обмін» (issue 106 decision 5, UX v2 §7.3, WCAG 2.1.4): on by default,
 * switched off in Settings, kept on the device.
 */
import { deviceStorage } from '../app/storage.ts';

const KEY = 'rl.keys';

export function shortcutsOn(storage: Pick<Storage, 'getItem'> = deviceStorage()): boolean {
  try {
    return storage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function setShortcutsOn(
  on: boolean,
  storage: Pick<Storage, 'setItem'> = deviceStorage(),
): void {
  try {
    storage.setItem(KEY, on ? '1' : '0');
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}
