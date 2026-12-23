/**
 * Network audit r1 M1: whether this device says it is online (`navigator.onLine`, `online`/`offline` events). A lost
 * line of the device itself is not a server restart: the restore banner tells them apart with this.
 */
import { useSyncExternalStore } from 'react';

function subscribe(change: () => void): () => void {
  window.addEventListener('online', change);
  window.addEventListener('offline', change);
  return () => {
    window.removeEventListener('online', change);
    window.removeEventListener('offline', change);
  };
}

/** Unknown support reads as online, as before this check. */
const onLine = (): boolean =>
  typeof navigator === 'undefined' ? true : navigator.onLine !== false;

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, onLine, () => true);
}
