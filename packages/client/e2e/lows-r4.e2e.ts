/**
 * Scenario audit r4: group 4 L-5, a «Покликати друга» link says on the onboarding steps that a friend calls; group 5
 * L-5, «Вперше в такій грі?» stays when a join by code is refused.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

for (const c of [
  {
    width: 360,
    height: 640,
    lang: 'Українська',
    next: 'Далі',
    line: 'Друг кличе тебе в гру. Ще кілька кроків',
  },
  {
    width: 1440,
    height: 900,
    lang: 'English',
    next: 'Next',
    line: 'A friend is calling you into the game. Just a few steps',
  },
] as const) {
  test(`${c.width}: a call link says a friend calls on the onboarding`, async ({ browser }) => {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      viewport: { width: c.width, height: c.height },
    });
    try {
      const page = await context.newPage();
      await page.goto('/c/CaLl123456');
      await expect(page.getByTestId('onb-room-waits')).toHaveCount(1);
      await page.getByRole('button', { name: c.lang }).click();
      await expect(page.getByTestId('onb-room-waits')).toHaveText(c.line);
      await page.screenshot({ path: test.info().outputPath(`call-waits-${c.width}.png`) });
    } finally {
      await context.close();
    }
  });
}

test('a refused code keeps «Вперше в такій грі?» on the hub', async ({ browser }) => {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 390, height: 844 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: 'Українська' }).click();
    await page.getByTestId('birth-month').selectOption('3');
    await page.getByTestId('birth-year').selectOption('2000');
    await page.getByRole('button', { name: 'Далі' }).click();
    await expect(page.getByTestId('nick')).toBeVisible();
    await page.getByRole('button', { name: 'Далі' }).click();
    await expect(page.getByTestId('onb-fork')).toBeVisible();

    await openPlay(page);
    await page.getByRole('textbox', { name: 'Код кімнати' }).fill('ABCDEF');
    await page.getByRole('button', { name: 'Зайти' }).click();
    await expect(page.getByTestId('notice')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('onb-fork')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('onb-fork')).toBeVisible();
  } finally {
    await context.close();
  }
});

test('a closed call link drops «Друг кличе» once it says the call is gone', async ({ browser }) => {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 390, height: 844 },
  });
  try {
    const page = await context.newPage();
    await page.route('**/api/invites/GoNe123456/preview', (route) =>
      route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' } }),
    );
    await page.goto('/c/GoNe123456');
    await page.getByRole('button', { name: 'Українська' }).click();
    await expect(page.getByTestId('onb-room-waits')).toBeVisible();
    await page.getByTestId('birth-month').selectOption('3');
    await page.getByTestId('birth-year').selectOption('2000');
    await page.getByRole('button', { name: 'Далі' }).click();
    await expect(page.getByTestId('invite-gone')).toBeVisible();
    await expect(page.getByTestId('onb-room-waits')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
