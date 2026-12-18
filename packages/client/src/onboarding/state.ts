/**
 * Whether this device still needs the first-launch steps (#94): language → age → nick. A device that already has a
 * guest (#69) or a seat played before onboarding existed, so it is never sent back through it.
 */
export const ONBOARDED_KEY = 'rl.onboarded';
const GUEST_TOKEN_KEY = 'rollisle.session';

export function needsOnboarding(storage: Pick<Storage, 'getItem'>): boolean {
  try {
    return storage.getItem(ONBOARDED_KEY) === null && storage.getItem(GUEST_TOKEN_KEY) === null;
  } catch {
    // Storage blocked: fail closed, the steps run again (the age answer is never stored anyway).
    return true;
  }
}

/**
 * The guest of this device is gone (its session moved to another browser, #94 decision 6): the next launch runs the
 * steps again, age included, instead of quietly making a new guest.
 */
export function forgetOnboarded(storage: Pick<Storage, 'removeItem'>): void {
  try {
    storage.removeItem(ONBOARDED_KEY);
  } catch {
    // Storage blocked: nothing was kept.
  }
}

export function markOnboarded(storage: Pick<Storage, 'setItem'>): void {
  try {
    storage.setItem(ONBOARDED_KEY, '1');
  } catch {
    // Private mode: the steps come again next launch.
  }
}
