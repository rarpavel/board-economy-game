/** Which version of the legal texts this device was told about or accepted (spec §25 З513, D773). */
import { LEGAL_VERSION } from './links.ts';

export const LEGAL_SEEN_KEY = 'rl.legal.seen';

export const legalSeen = (storage: Pick<Storage, 'getItem'>): boolean =>
  storage.getItem(LEGAL_SEEN_KEY) === LEGAL_VERSION;

export const markLegalSeen = (storage: Pick<Storage, 'setItem'>): void =>
  storage.setItem(LEGAL_SEEN_KEY, LEGAL_VERSION);

/** The first launch accepts the texts in force; a version announced for later is still news to this player. */
export function legalAccepted(
  storage: Pick<Storage, 'setItem'>,
  now: number,
  version: string = LEGAL_VERSION,
): void {
  if (now >= Date.parse(version)) markLegalSeen(storage);
}
