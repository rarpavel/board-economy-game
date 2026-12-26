/**
 * Scenario audit r2 group 7 H-2. On a small phone with large text a toast («Плата за вивіску → банку…») shrank to a
 * 48 px column beside the zoom buttons, its words fell out of it onto «Кинути», and the first tap went to the toast.
 * Now the stack takes the width under the HUD and stops above the dock: the centre of «Кинути» takes the tap, and
 * the toast's text stays inside it. The toast is put into the stack by hand (a real one needs a rent or a fee).
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

async function toRoll(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
}

/** What takes a tap across the middle of «Кинути» while a long toast is up, and whether its text fits the toast. */
function probe(): { covered: number; spills: boolean } {
  const stack = document.querySelector('.rl-toasts');
  const roll = [...document.querySelectorAll<HTMLElement>('button')].find((b) =>
    /^Кинути/.test(b.innerText),
  );
  if (stack === null || roll === undefined) throw new Error('no toast stack or «Кинути»');
  const toast = document.createElement('li');
  toast.className = 'rl-toastx info';
  toast.style.animation = 'none';
  toast.textContent = 'Плата за вивіску → банку: 100. Тут нема власника, платиш банку';
  stack.append(toast);
  const b = roll.getBoundingClientRect();
  let hit = 0;
  let n = 0;
  for (let x = b.left + 4; x < b.right - 4; x += 8) {
    n += 1;
    const el = document.elementFromPoint(x, b.top + b.height / 2);
    if (el?.closest('.rl-toasts')) hit += 1;
  }
  const spills = toast.scrollWidth > toast.clientWidth + 1;
  toast.remove();
  return { covered: hit / n, spills };
}

for (const size of [
  { width: 360, height: 640 },
  { width: 375, height: 667 },
]) {
  test(`${size.width}×${size.height}: a long toast at 150–200 % leaves «Кинути» free`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true });
    try {
      const page = await context.newPage();
      await toRoll(page);
      for (const scale of [150, 170, 200]) {
        await page.evaluate((v) => localStorage.setItem('rl.textScale', String(v)), scale);
        await page.evaluate(() =>
          window.dispatchEvent(new StorageEvent('storage', { key: 'rl.textScale' })),
        );
        await expect(page.locator('html')).toHaveAttribute('data-text-large', '');
        await expect
          .poll(() =>
            page.evaluate(() =>
              getComputedStyle(document.documentElement).getPropertyValue('--text-scale').trim(),
            ),
          )
          .toBe(String(scale / 100));
        // The frame measures the HUD and the dock again after the text grows.
        await page.waitForTimeout(400);
        expect(await page.evaluate(probe), `${scale} %`).toEqual({ covered: 0, spills: false });
      }
    } finally {
      await context.close();
    }
  });
}
