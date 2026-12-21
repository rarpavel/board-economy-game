/**
 * Re-audit r2 H19: the island's life rests while something lies over the board (the match sheet, the menu, a modal)
 * and comes back when it closes; a device that cannot keep up steps the board down on its own (#79 decision 3).
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

interface Power {
  step: number;
  life: boolean;
}

async function match(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  await expect.poll(() => power(page)).not.toBeNull();
  return { context, page };
}

function power(page: Page): Promise<Power | null> {
  return page.evaluate(() => {
    const hooks = window as unknown as { __rollisleBoard?: { power: () => Power } };
    return hooks.__rollisleBoard?.power() ?? null;
  });
}

const life = async (page: Page): Promise<boolean | undefined> => (await power(page))?.life;

test('360×640: life rests under the sheet, the menu and its modal, and lives again after', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const { context, page } = await match(browser);
  try {
    // Headless GL may be slow enough to step down on its own; here the covers alone decide.
    await page.evaluate(() => {
      const hooks = window as unknown as { __rollisleBoard?: { autoPower: (on: boolean) => void } };
      hooks.__rollisleBoard?.autoPower(false);
    });
    await expect.poll(() => life(page)).toBe(true);
    const slot = page.getByTestId('dock-property');
    await slot.click();
    await expect.poll(() => life(page)).toBe(false);
    await page.getByTestId('match-sheet').getByRole('button', { name: 'Закрити' }).click();
    await expect.poll(() => life(page)).toBe(true);
    await page.getByTestId('menu-open').click();
    await expect(page.getByTestId('match-menu')).toBeVisible();
    await expect.poll(() => life(page)).toBe(false);
    await page
      .getByTestId('match-menu')
      .getByRole('button', { name: 'Здатися', exact: true })
      .click();
    await expect(page.getByTestId('match-confirm')).toBeVisible();
    await expect.poll(() => life(page)).toBe(false);
    await page.getByTestId('match-confirm-cancel').click();
    await expect(page.getByTestId('match-confirm')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('match-menu')).toHaveCount(0);
    await expect.poll(() => life(page)).toBe(true);
  } finally {
    await context.close();
  }
});

test('a device that cannot keep up steps down to economy, then to no life', async ({ browser }) => {
  test.setTimeout(90_000);
  const { context, page } = await match(browser);
  try {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
    await expect.poll(async () => (await power(page))?.step, { timeout: 60_000 }).toBe(2);
    expect(await life(page)).toBe(false);
  } finally {
    await context.close();
  }
});
