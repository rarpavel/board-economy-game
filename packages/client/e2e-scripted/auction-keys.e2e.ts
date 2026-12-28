/**
 * Scenario audit r1 group 7 M4 and M6 (spec §25 З40, З41). On a phone with «Розмір тексту» 200 % the auction shows
 * «Пас» and the opening bid without scrolling. From the keyboard the auction takes free focus to its heading, the bids and
 * «Пас» are the next Tab stops, and the first Tab of the match is «До дій», which goes to the main action.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

async function toAuction(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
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

async function withPage(
  browser: Browser,
  options: Parameters<Browser['newContext']>[0],
  run: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext(options);
  await context.addInitScript(() => localStorage.setItem('rl.textScale', '200'));
  try {
    await run(await context.newPage());
  } finally {
    await context.close();
  }
}

test('360×640 phone at 200 %: «Пас» and the opening bid are in view', async ({ browser }) => {
  test.setTimeout(90_000);
  await withPage(
    browser,
    { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true },
    async (page) => {
      await toAuction(page);
      await expect(page.getByRole('button', { name: 'Пас', exact: true })).toBeInViewport({
        ratio: 1,
      });
      // A bot can bid first on a slow runner: then the opening bid is «Підняти ставку до …» (as below).
      await expect(
        page.getByRole('button', { name: /^(Почати з|Підняти ставку до) / }).first(),
      ).toBeInViewport({ ratio: 1 });
    },
  );
});

test('keyboard: focus on the auction heading, then the bids and «Пас»; «До дій» first', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await toAuction(page);
    await expect(page.locator('#auction-title')).toBeFocused();
    // «До дій»: the first control of the match, shown only under keyboard focus; during the auction it goes to the
    // card's bids (no main action while the auction is open).
    const skip = page.getByTestId('skip-to-actions');
    const first = await page.evaluate(
      () =>
        document.querySelector<HTMLElement>(
          'main.screen.match :is(button, a[href], input, select, textarea, [tabindex="0"])',
        )?.dataset.testid,
    );
    expect(first).toBe('skip-to-actions');
    await skip.focus();
    await expect(skip).toHaveAccessibleDescription(/^Enter — головна дія ходу · B — «Будувати»/);
    const box = await skip.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(40);
    await page.keyboard.press('Enter');
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.closest('.auction-card') !== null))
      .toBe(true);
    await page.locator('#auction-title').focus();
    const pass = page.getByRole('button', { name: 'Пас', exact: true });
    // A bot can bid first on a slow runner: then the opening bid is «Підняти ставку до …».
    const OPEN = /^(Почати з|Підняти ставку до) /;
    const start = page.getByRole('button', { name: OPEN }).first();
    const stops: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      await page.keyboard.press('Tab');
      stops.push(await page.evaluate(() => document.activeElement?.textContent?.trim() ?? ''));
    }
    // Within five Tabs from the heading (the audit counted 15 to the opening bid and 19 to «Пас»).
    const at = (re: RegExp): number => stops.findIndex((s) => re.test(s));
    expect(at(/^(Почати з|\+)/), stops.join(' | ')).toBe(0);
    expect(at(/^Пас$/), stops.join(' | ')).toBeGreaterThan(0);
    await expect(pass).toBeVisible();
    // Enter on the focused bid bids (native): the high bid becomes its amount (a bot may raise it right after).
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { seenHigh: string[] }).seenHigh = seen;
      new MutationObserver(() => {
        const el = document.querySelector('[data-testid="auction-high"]');
        if (el?.textContent) seen.push(el.textContent);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    // A bot's bid between the focus and Enter replaces the focused bid (CI 28.12: «Ставка 39, Бот 2» only): then the
    // keys go to the new opening bid.
    await expect(async () => {
      await start.focus();
      const bid = await start.getAttribute('data-amount');
      await page.keyboard.press('Enter');
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { seenHigh: string[] }).seenHigh), {
          timeout: 4000,
        })
        .toContainEqual(expect.stringMatching(new RegExp(`^Ставка ${bid ?? ''}, (?!Бот )`)));
    }).toPass(SETTLED);
  } finally {
    await context.close();
  }
});
