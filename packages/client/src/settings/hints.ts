/**
 * «Підказки» (#96 decision 5, UX v2 §4.4): on by default, kept on the device and sent with every join (create, code,
 * rejoin, rematch), so a restarted or rematch room keeps the choice. Off = the room sends no ledger hints and adds
 * no hint budget, except in «Перша гра» (#95 decision 8).
 */
import { deviceStorage } from '../app/storage.ts';

const KEY = 'rl.hints';

export function hintsOn(storage: Pick<Storage, 'getItem'> = deviceStorage()): boolean {
  try {
    return storage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function setHintsOn(on: boolean, storage: Pick<Storage, 'setItem'> = deviceStorage()): void {
  try {
    storage.setItem(KEY, on ? '1' : '0');
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}
