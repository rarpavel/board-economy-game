/**
 * Re-audit r3 u4 M4: a costly one-tap action (a level sale loses half its price and a lap of rent) asks once more in
 * place. The first tap arms the button for one key; a second tap on the same key within `ARM_MS` does it. It disarms
 * by itself, so a stray tap later never sells.
 */
import { useCallback, useEffect, useState } from 'react';

/** How long an armed button waits for the second tap. */
export const ARM_MS = 4000;

export interface Armed {
  /** The armed key, or null. */
  readonly armed: number | null;
  /** True when this tap on `key` should act (it was armed); otherwise arms `key` and returns false. */
  readonly confirm: (key: number) => boolean;
  readonly disarm: () => void;
}

export function useArmed(): Armed {
  const [armed, setArmed] = useState<number | null>(null);
  useEffect(() => {
    if (armed === null) return;
    const id = window.setTimeout(() => setArmed(null), ARM_MS);
    return () => window.clearTimeout(id);
  }, [armed]);
  const confirm = useCallback(
    (key: number): boolean => {
      if (armed === key) {
        setArmed(null);
        return true;
      }
      setArmed(key);
      return false;
    },
    [armed],
  );
  const disarm = useCallback(() => setArmed(null), []);
  return { armed, confirm, disarm };
}
