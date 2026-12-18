/**
 * The server picks a week's goals when the week is first read (issue 114 decision 3): the hub reads them on load and
 * again when the week turns, so matches of a week the player never opened still count.
 */
import { useEffect } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { loadGoals, resetDelay } from '../net/goals.ts';

/** A little after midnight, so the server is surely in the new week. */
const AFTER_RESET_MS = 5000;

export function useWeekStart(fetchFn: typeof fetch = fetch): void {
  useEffect(() => {
    let live = true;
    let timer: number | undefined;
    const read = async (): Promise<void> => {
      const token = await TOKENS.get();
      if (!live || token === null) return;
      const goals = await loadGoals(ENDPOINT, token, fetchFn);
      if (!live || goals === null) return;
      const delay = resetDelay(goals.resetsAt, Date.now());
      if (delay !== null) timer = window.setTimeout(() => void read(), delay + AFTER_RESET_MS);
    };
    void read();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [fetchFn]);
}
