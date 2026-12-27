/**
 * Scenario audit r2 group 7 H-1 and clarity audit r2 H4. In the phone frame the auction card fits the room over the
 * dock: its name on top, «Пас» at the foot, and the high bid (or the nominal and the timer) between them, not under
 * «Пас»; the raises stay on the screen. Checked where they were lost: an ordinary phone at 150 and 200 % text, a short
 * phone at 200 %, the phone on its side at 200 %, and the short phone at 100 % with four players.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

async function toAuction(page: Page, seats: 2 | 4): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  if (seats === 2) {
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
  }
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click({ timeout: 20_000 });
  const match = page.getByTestId('match');
  const roll = page.getByRole('button', { name: 'Кинути', exact: true });
  await expect(roll).toBeVisible({ timeout: 20_000 });
  await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
  await roll.click();
  await expect(page.getByRole('button', { name: /^Купити за / })).toBeVisible(SETTLED);
  await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
  await page.getByRole('button', { name: 'Не купувати' }).click();
  await expect(page.getByTestId('auction')).toBeVisible(SETTLED);
  await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
}

/** Bottom of `above` is over the top of «Пас»'s row, and «Пас» and every bid are wholly on the screen. */
async function expectClear(page: Page, above: string): Promise<void> {
  const card = page.getByTestId('auction');
  const pass = card.getByRole('button', { name: 'Пас', exact: true });
  await expect(pass).toBeInViewport({ ratio: 1 });
  // All bids in one read: a bot's bid re-renders the list and can change how many there are, so a count taken before
  // it and buttons checked one by one after it could wait on an index that is gone.
  await expect
    .poll(() =>
      page.locator('.auction-bids button').evaluateAll((els) =>
        els.every((el) => {
          const r = el.getBoundingClientRect();
          return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
        }),
      ),
    )
    .toBe(true);
  const top = await card.locator(above).boundingBox();
  const foot = await card.locator('.foot').boundingBox();
  const rib = await card.locator('.rib').boundingBox();
  if (top === null || foot === null || rib === null)
    throw new Error('auction card is not laid out');
  expect(top.y).toBeGreaterThanOrEqual(rib.y + rib.height - 1);
  expect(top.y + top.height).toBeLessThanOrEqual(foot.y + 1);
}

async function withPage(
  browser: Browser,
  size: { width: number; height: number },
  scale: number,
  run: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true });
  // «Підказки» on, as for a new player: the hint line is what made the card too tall (the suite turns them off).
  await context.addInitScript((v) => {
    localStorage.setItem('rl.textScale', v);
    localStorage.setItem('rl.hints', '1');
  }, String(scale));
  try {
    await run(await context.newPage());
  } finally {
    await context.close();
  }
}

const leaderCases = [
  { size: { width: 390, height: 844 }, scale: 150 },
  { size: { width: 390, height: 844 }, scale: 200 },
  { size: { width: 360, height: 640 }, scale: 200 },
  { size: { width: 844, height: 390 }, scale: 200 },
];

for (const { size, scale } of leaderCases) {
  test(`${size.width}×${size.height} at ${scale} %: the high bid sits over «Пас», the raises on screen`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    await withPage(browser, size, scale, async (page) => {
      await toAuction(page, 2);
      // The bot bids about 2 s in; then the viewer has the raises and «Пас».
      await expect(page.getByTestId('auction-high')).toBeAttached({ timeout: 15_000 });
      await expect(page.locator('.auction-bids button.bid')).toHaveCount(3);
      await expectClear(page, '.auction-lead');
    });
  });
}

test('360×640 at 100 % with four players: the nominal and the timer are over «Пас»', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  await withPage(browser, { width: 360, height: 640 }, 100, async (page) => {
    await toAuction(page, 4);
    await expect(page.getByTestId('auction').getByTestId('timer')).toBeInViewport({ ratio: 1 });
    await expectClear(page, '.auction-top');
  });
});
