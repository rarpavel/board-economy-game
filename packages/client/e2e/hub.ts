/**
 * UI redesign S1: a phone's hub keeps the ways to play in the «Грати» sheet behind the big «Грати» button; from
 * 768 px they are the panel on the right. Tests that set up a room or a solo match from the hub call this first: it
 * waits for the hub and opens the sheet when there is one (and is a no-op when it is open or on a wide screen).
 */
import { expect, type Page } from '@playwright/test';

export async function openPlay(page: Page): Promise<void> {
  const hero = page.getByTestId('hub-play');
  const sheet = page.getByTestId('play-sheet');
  await expect(hero.or(page.locator('.hub-side'))).toBeVisible({ timeout: 15_000 });
  if ((await sheet.isVisible()) || !(await hero.isVisible())) return;
  await hero.click();
  await expect(sheet).toBeVisible();
  // The sheet slides in: let it settle so positions measured next are final.
  await sheet.evaluate((el) =>
    Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))),
  );
}
