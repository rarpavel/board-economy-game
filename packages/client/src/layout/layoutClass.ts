/**
 * Issue 103 decision 1: the D207 breakpoints in one place. Desktop from 1024 × 640; a window under 500 high and
 * wider than tall is a phone in landscape; otherwise tablet from 768 wide (also ≥1024 × 500–639), else a phone.
 * Units are CSS px (= pt on the web). Issues 104 and 105 reuse it; no screen reads the window size itself.
 */
import { bp } from '../design/tokens.ts';

export type LayoutClass = 'phonePortrait' | 'phoneLandscape' | 'tablet' | 'desktop';

export function layoutClass({ width, height }: { width: number; height: number }): LayoutClass {
  if (width >= bp('desktop-min-width') && height >= bp('desktop-min-height')) return 'desktop';
  // A window under 500 high and wider than tall is a phone in landscape even when it is 768–1023 wide (1000 × 480).
  if (height < bp('landscape-max-height') && width > height) return 'phoneLandscape';
  return width >= bp('tablet-min-width') ? 'tablet' : 'phonePortrait';
}
