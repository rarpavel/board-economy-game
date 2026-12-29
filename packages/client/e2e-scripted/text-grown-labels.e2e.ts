/**
 * Scenario audit r3 group 7 M-1, M-8, L-12 (spec §25 З123): with larger text on a 360×640 phone no label spills out of
 * its button and nothing pushes the page wider than the screen.
 * - 140 %: «Купити за 70» on the buy card of «Перша гра» and the dock captions («Будувати») stay inside their buttons.
 * - 200 %: on the hub's «З друзями» the «+» of «Годинник партії» and, on «Друзі», the player's own code stay on the
 *   screen.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { SETTLED } from './settled.ts';

const PHONE = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true } as const;

/** The labels of `buttons` whose text runs past their button's sides or the screen. */
async function spilled(buttons: Locator): Promise<string[]> {
  return buttons.evaluateAll((els) =>
    els.flatMap((b) => {
      const r = b.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(b);
      const t = range.getBoundingClientRect();
      const out = t.left < r.left - 1 || t.right > r.right + 1 || r.right > innerWidth + 1;
      return out
        ? [`«${(b.textContent ?? '').trim()}» ${Math.round(t.width)} px in ${Math.round(r.width)}`]
        : [];
    }),
  );
}

async function pageWidth(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth);
}

test('140 %: the buy card and the dock keep their labels inside the buttons', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    ...PHONE,
    storageState: { cookies: [], origins: [] },
  });
  try {
    await context.addInitScript(() => localStorage.setItem('rl.textScale', '140'));
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: 'Українська' }).click();
    await page.getByTestId('birth-month').selectOption('3');
    await page.getByTestId('birth-year').selectOption('2000');
    await page.getByRole('button', { name: 'Далі' }).click();
    await page.getByRole('button', { name: 'Далі' }).click();
    await page.getByRole('button', { name: 'Так, почати навчальну партію' }).click();
    await page
      .getByRole('button', { name: 'Кинути', exact: true })
      .first()
      .click({ timeout: 60_000 });
    await expect(page.locator('.buy-card')).toBeVisible(SETTLED);
    await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
    expect(await spilled(page.locator('.buy-card button, .match-dock .rl2-slot'))).toEqual([]);
    expect(await pageWidth(page)).toBeLessThanOrEqual(360);
  } finally {
    await context.close();
  }
});

test('200 %: the room clock stepper and the friend code stay on the screen', async ({
  browser,
}) => {
  const context = await browser.newContext(PHONE);
  try {
    await context.addInitScript(() => {
      localStorage.setItem('rl.textScale', '200');
      // The friends screen only needs a token to ask for its list.
      localStorage.setItem('rollisle.session', 'e2e-token');
    });
    const page = await context.newPage();
    await page.route('**/api/friends', (route) =>
      route.fulfill({
        status: 200,
        json: { code: 'Q3XNCW', tag: 5, friends: [], incoming: [] },
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      }),
    );
    await page.goto('/');
    await page.getByRole('button', { name: 'З друзями Створити кімнату', exact: true }).click();
    const up = page.getByRole('button', { name: 'Годинник партії +' });
    await up.scrollIntoViewIfNeeded();
    await expect(up).toBeInViewport({ ratio: 1 });
    expect(await pageWidth(page)).toBeLessThanOrEqual(360);

    await page.goto('/');
    await page.getByTestId('open-friends').click();
    const code = page.getByTestId('my-code');
    await expect(code).toHaveText('Q3XNCW');
    await code.scrollIntoViewIfNeeded();
    await expect(code).toBeInViewport({ ratio: 1 });
    expect(await pageWidth(page)).toBeLessThanOrEqual(360);
  } finally {
    await context.close();
  }
});
