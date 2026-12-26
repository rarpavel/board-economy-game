/**
 * Scenario audit r2 group 1 L-4: a new person from a friend's room link went through language, age and nick with no
 * word that a room waits. Each step (and the in-app-browser screen) now says it (390 Ukrainian, 360 and desktop English); a plain launch does not.
 */
import { expect, test } from '@playwright/test';

const CASES = [
  {
    viewport: { width: 390, height: 844 },
    locale: 'uk-UA',
    lang: 'Українська',
    next: 'Далі',
    line: 'Друг чекає тебе в кімнаті. Ще кілька кроків',
  },
  {
    viewport: { width: 360, height: 640 },
    locale: 'en-GB',
    lang: 'English',
    next: 'Next',
    line: 'A friend is waiting for you in a room. Just a few steps',
  },
  {
    viewport: { width: 1440, height: 900 },
    locale: 'en-GB',
    lang: 'English',
    next: 'Next',
    line: 'A friend is waiting for you in a room. Just a few steps',
  },
] as const;

for (const c of CASES) {
  test(`a room link says a friend waits on each step (${c.viewport.width})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      locale: c.locale,
      viewport: c.viewport,
    });
    try {
      const page = await context.newPage();
      await page.goto('/r/ABCD34');
      const line = page.getByTestId('onb-room-waits');
      await expect(line).toHaveText(c.line);
      await page.getByRole('button', { name: c.lang }).click();
      await expect(line).toBeVisible();
      await page.getByTestId('birth-month').selectOption('3');
      await page.getByTestId('birth-year').selectOption('2000');
      await page.getByRole('button', { name: c.next }).click();
      await expect(page.getByTestId('nick-input')).toBeVisible();
      await expect(line).toBeInViewport();
      await page.screenshot({ path: test.info().outputPath(`nick-${c.viewport.width}.png`) });
    } finally {
      await context.close();
    }
  });
}

test('a plain launch has no such line', async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Українська' })).toBeVisible();
    await expect(page.getByTestId('onb-room-waits')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
