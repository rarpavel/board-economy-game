/**
 * Scenario audit r3 group 1 (З211): the bad-character line comes into view on a laptop panel (M-1), a full room under
 * five seats asks for one (M-3), and a seat more says the new match clock (M-7).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('1366×657: the line about a character codes never have is in view (M-1)', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 657 });
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('textbox', { name: 'Код кімнати' }).fill('rq0');
  const hint = page.getByTestId('code-bad-char');
  await expect(hint).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath('bad-char-1366.png') });
});

const CASES = [
  {
    name: 'phone uk',
    viewport: { width: 360, height: 640 },
    locale: 'uk-UA',
    create: 'Створити кімнату',
    seats: 'Місця',
    full: "Попроси хоста додати місце: їх може бути до п'яти",
    clock: 'Годинник партії тепер 25 хв',
  },
  {
    name: 'desktop en',
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    create: 'Create a room',
    seats: 'Seats',
    full: 'Ask the host to add a seat: a room takes up to five',
    clock: 'The game clock is now 25 min',
  },
] as const;

for (const c of CASES) {
  test(`a full room asks for a seat, a seat more says the clock (${c.name})`, async ({
    browser,
  }) => {
    const hostContext = await browser.newContext({ locale: c.locale, viewport: c.viewport });
    const guestContext = await browser.newContext({ locale: c.locale });
    const lateContext = await browser.newContext({
      locale: c.locale,
      viewport: { width: 390, height: 844 },
    });
    try {
      const host = await hostContext.newPage();
      await host.goto('/');
      await openPlay(host);
      await host.getByRole('button', { name: c.create }).click();
      const code = ((await host.getByTestId('room-code').textContent()) ?? '').trim();
      const minus = host.getByRole('button', { name: `${c.seats} −` });
      for (const n of ['3', '2']) {
        await minus.click();
        await expect(host.getByTestId('room-seats')).toHaveText(n);
      }
      const guest = await guestContext.newPage();
      await guest.goto(`/r/${code}`);
      await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
      await expect(host.getByTestId('room-invite')).toHaveCount(0);

      const late = await lateContext.newPage();
      await late.goto(`/r/${code}`);
      await expect(late.getByTestId('notice-hint')).toHaveText(c.full, { timeout: 15_000 });
      await late.screenshot({ path: test.info().outputPath(`full-390-${c.locale}.png`) });

      const plus = host.getByRole('button', { name: `${c.seats} +` });
      for (const n of ['3', '4']) {
        await plus.click();
        await expect(host.getByTestId('room-seats')).toHaveText(n);
      }
      await expect(host.getByTestId('room-invite')).toBeVisible();
      await plus.click();
      await expect(host.getByTestId('room-seats')).toHaveText('5');
      await expect(host.getByTestId('room-clock-moved')).toHaveText(c.clock);
      await host.getByTestId('room-clock-moved').scrollIntoViewIfNeeded();
      await host.screenshot({ path: test.info().outputPath(`clock-${c.viewport.width}.png`) });
    } finally {
      await hostContext.close();
      await guestContext.close();
      await lateContext.close();
    }
  });
}
