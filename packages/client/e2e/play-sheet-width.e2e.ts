/**
 * Scenario audit r1 L-3: on a 390 px phone the «Грати» sheet with a refusal under the code field stays within the
 * screen (the page was 402 px wide and the sheet was cut on the left).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('a refusal in the «Грати» sheet does not widen the page on a 390 px phone', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const p = await context.newPage();
    await p.goto('/');
    await openPlay(p);
    await p.getByRole('textbox', { name: 'Код кімнати' }).fill('KQTY9X');
    await p.getByRole('button', { name: 'Ввести код' }).click();
    const sheet = p.getByTestId('play-sheet');
    await expect(sheet.getByTestId('notice')).toBeVisible();
    const width = await p.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(390);
    const box = await sheet.boundingBox();
    if (box === null) throw new Error('the sheet has no box');
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  } finally {
    await context.close();
  }
});
