/**
 * «Я користуюсь скрінрідером» (issue 106 decisions 6 and 7; D209, D224): off by default, kept on the device. When on,
 * the client asks the room for personal ×2 timers as soon as it has a seat in a match.
 */
import { deviceStorage } from '../app/storage.ts';

const KEY = 'rl.screenReader';

export function screenReaderOn(storage: Pick<Storage, 'getItem'> = deviceStorage()): boolean {
  try {
    return storage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setScreenReaderOn(
  on: boolean,
  storage: Pick<Storage, 'setItem'> = deviceStorage(),
): void {
  try {
    storage.setItem(KEY, on ? '1' : '0');
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}
