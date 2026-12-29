/**
 * The system «back» (browser button, phone gesture) for a full-screen layer over a hub screen: it closes the layer and
 * leaves the screen under it open. The hub (Home.tsx) owns the page's `popstate` and asks here first: two listeners
 * on `window` run in the order they were added, so the layer cannot take the event from the hub by itself.
 */
import { useEffect, useRef } from 'react';

const layers: { current: () => void }[] = [];

/** Closes the top layer; false = none is open, «back» is the hub's own. */
export function closeOnBack(): boolean {
  const top = layers.at(-1);
  top?.current();
  return top !== undefined;
}

/** `rlHubScreen`: under the layer or after it, the entry counts as the hub screen's own too. */
const ENTRY = { rlHubScreen: true, rlLayer: true };

export function useBackCloses(onClose: () => void): void {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    // An entry left by a layer closed on screen serves the next one.
    if ((history.state as { rlLayer?: boolean } | null)?.rlLayer !== true)
      history.pushState(ENTRY, '');
    layers.push(close);
    return () => {
      layers.splice(layers.indexOf(close), 1);
    };
  }, []);
}
