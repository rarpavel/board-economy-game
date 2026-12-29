/**
 * The system «back» (browser button, phone gesture) for a layer over a hub screen: it closes the top layer and leaves the
 * screen under it open. The hub (Home.tsx) owns the page's `popstate` and asks here first: two listeners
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

/** How many layers the current history entry stands for; `rlHubScreen`: it counts as the hub screen's own too. */
const entryFor = (depth: number) => ({ rlHubScreen: true, rlLayer: depth });
const entryDepth = (): number => (history.state as { rlLayer?: number } | null)?.rlLayer ?? 0;

/** One history entry per open layer: a layer over another layer needs its own, so «back» goes through both. */
export function useBackCloses(onClose: () => void, open = true): void {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    layers.push(close);
    // An entry left by a layer closed on screen serves the next one.
    if (entryDepth() < layers.length) history.pushState(entryFor(layers.length), '');
    return () => {
      layers.splice(layers.indexOf(close), 1);
    };
  }, [open]);
}
