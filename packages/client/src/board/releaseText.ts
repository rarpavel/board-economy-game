import type { Text } from 'pixi.js';

/**
 * Lets go of a text whose board is going away (spec §25 З710). PixiJS keeps the style of every line it measured in a
 * page-wide cache (`CanvasTextMetrics`), and the style knows its text by the listener: through the text's parents the
 * whole old board stayed in memory, one more after each match. Destroying the app does not cut this, it leaves the
 * stage's children as they are. The text itself may still be touched after this.
 */
export function releaseText(text: Text): void {
  text.style.removeAllListeners();
}
