/**
 * The strip under an iPhone's clock (З1032). In Safari and in the game opened from the Home Screen the page starts below
 * the clock, and iOS paints the strip above it with the background of the page itself, cream, whatever the screen shows.
 * A screen with its own colour at the top gives that colour to the page while it is open. Only iOS: elsewhere nobody
 * sees the page's background as a strip, and it stays as it is.
 */
import { useLayoutEffect } from 'react';

/** The open screen's colour, and that of a layer which covers it whole (the role pick, the results). */
const edges = { screen: '', layer: '' };

function paint(at: keyof typeof edges, css: string): void {
  edges[at] = css;
  const top = edges.layer || edges.screen;
  document.documentElement.style.backgroundColor = top;
  document.body.style.backgroundColor = top;
}

function isIos(): boolean {
  return typeof CSS !== 'undefined' && CSS.supports?.('-webkit-touch-callout', 'none') === true;
}

/** `css`: the colour at the top of the screen; null when the screen lies on the page's own background. */
export function usePageEdge(css: string | null, at: keyof typeof edges = 'screen'): void {
  useLayoutEffect(() => {
    if (css === null || !isIos()) return;
    paint(at, css);
    return () => paint(at, '');
  }, [css, at]);
}
