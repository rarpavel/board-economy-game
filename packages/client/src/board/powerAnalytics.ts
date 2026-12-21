/**
 * Re-audit r3 i4 M2: each window a match's board decided on goes to product analytics as `board_power` (texts-v1
 * §10), so the share of boards that stepped down, and of browsers that only capped their frames, comes from devices.
 * Subscribed once per page; the analytics module keeps its own consent rules. Loaded lazily: the board module stays
 * free of the page's endpoint and storage (node tests import it).
 */
import { onPowerWindow, powerProps } from './autoPower.ts';

let wired = false;

/** Starts sending the board's windows to analytics (idempotent). */
export function wirePowerAnalytics(): void {
  if (wired) return;
  wired = true;
  onPowerWindow((w) => {
    void import('../analytics/instance.ts').then(
      ({ analytics }) => analytics().track('board_power', powerProps(w)),
      () => undefined,
    );
  });
}
