/**
 * The strip under an iPhone's clock (З1032). In Safari and in the game opened from the Home Screen the page starts below
 * the clock, and iOS paints the strip above it with the background of the page itself, cream, whatever the screen shows.
 * A screen with its own colour at the top gives that colour to the page while it is open. Only iOS: elsewhere nobody
 * sees the page's background as a strip, and it stays as it is.
 */
import { useLayoutEffect } from 'react';

function paint(css: string): void {
  document.documentElement.style.backgroundColor = css;
  document.body.style.backgroundColor = css;
}

function isIos(): boolean {
  return typeof CSS !== 'undefined' && CSS.supports?.('-webkit-touch-callout', 'none') === true;
}

/** `css`: the colour at the top of the screen; null when the screen lies on the page's own background. */
export function usePageEdge(css: string | null): void {
  useLayoutEffect(() => {
    if (css === null || !isIos()) return;
    paint(css);
    return () => paint('');
  }, [css]);
}
