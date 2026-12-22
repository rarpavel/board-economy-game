/**
 * Re-audit r3 u5 M3: contrast of text as it is drawn, not of a token pair. The element's text colour is read from its
 * computed style; what lies under the text is a screenshot of the element's box with its text made transparent, so a
 * gradient, a dim layer or a HUD showing through all count. The result is the contrast that 90 % of the box's pixels
 * reach (a ring's stroke or a corner may be under the rest); `share` 0 takes the worst pixel instead, for text over a
 * flat dim where anything showing through is a defect (re-audit r4 u5 M1: a HUD chip covers less than 10 % of a box).
 */
import type { Locator } from '@playwright/test';

/** WCAG relative luminance of an sRGB colour 0–255. */
function luminance([r, g, b]: readonly [number, number, number]): number {
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function ratio(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export async function renderedContrast(text: Locator, share = 0.1): Promise<number> {
  const color = await text.evaluate((el) => getComputedStyle(el).color);
  const rgb = color
    .match(/[\d.]+/g)
    ?.slice(0, 3)
    .map(Number);
  if (rgb === undefined || rgb.length !== 3) throw new Error(`unreadable colour ${color}`);
  const ink = luminance(rgb as [number, number, number]);
  await text.evaluate((el) => {
    const s = (el as HTMLElement).style;
    s.setProperty('color', 'transparent', 'important');
    s.setProperty('text-shadow', 'none', 'important');
  });
  const png = await text.screenshot({ animations: 'disabled' });
  await text.evaluate((el) => {
    const s = (el as HTMLElement).style;
    s.removeProperty('color');
    s.removeProperty('text-shadow');
  });
  // Decode in the page: the browser has a PNG decoder, the test runner has none without a new dependency.
  const pixels = await text.page().evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('no 2d context');
    ctx.drawImage(bitmap, 0, 0);
    return Array.from(ctx.getImageData(0, 0, bitmap.width, bitmap.height).data);
  }, png.toString('base64'));
  const ratios: number[] = [];
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    ratios.push(ratio(ink, luminance([pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0])));
  }
  ratios.sort((a, b) => a - b);
  return ratios[Math.floor(ratios.length * share)] ?? 1;
}
