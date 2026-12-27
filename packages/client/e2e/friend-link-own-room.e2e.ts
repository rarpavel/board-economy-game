/**
 * Scenario audit r4 group 1 H-1: a friend's link pasted into the tab where the player waits in their own room led
 * back to the own room without a word. Now an empty own room goes over to the friend's, a room with others asks first,
 * and a running match stays and says why.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function player(browser: Browser, contexts: BrowserContext[], width = 390): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width, height: width < 768 ? 844 : 900 },
  });
  contexts.push(context);
  return context.newPage();
}

async function createRoom(page: Page): Promise<string> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  const code = (await page.getByTestId('room-code').textContent())?.trim() ?? '';
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  return code;
}

async function joinByCode(page: Page, code: string): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('textbox', { name: 'Код кімнати' }).fill(code);
  await page.getByRole('button', { name: 'Зайти' }).click();
  await expect(page.getByTestId('room-code')).toHaveText(code);
}

for (const width of [360, 1440]) {
  test(`${width}: an empty own room goes over to the friend's link`, async ({ browser }) => {
    const contexts: BrowserContext[] = [];
    try {
      const lina = await player(browser, contexts, width);
      const linaCode = await createRoom(lina);
      const roma = await player(browser, contexts, width);
      const romaCode = await createRoom(roma);
      expect(romaCode).not.toBe(linaCode);

      await roma.goto(`/r/${linaCode}`);
      await expect(roma.getByTestId('room-code')).toHaveText(linaCode, { timeout: 15_000 });
      await expect(roma.getByTestId('link-ask')).toHaveCount(0);
      await expect(lina.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
      await roma.screenshot({ path: test.info().outputPath(`went-over-${width}.png`) });
    } finally {
      for (const c of contexts) await c.close();
    }
  });
}

test('a own room with a guest asks first: «Лишитися» stays, «Перейти» goes', async ({
  browser,
}) => {
  const contexts: BrowserContext[] = [];
  try {
    const lina = await player(browser, contexts);
    const linaCode = await createRoom(lina);
    const roma = await player(browser, contexts);
    const romaCode = await createRoom(roma);
    const guest = await player(browser, contexts);
    await joinByCode(guest, romaCode);

    await roma.goto(`/r/${linaCode}`);
    const ask = roma.getByTestId('link-ask');
    await expect(ask).toBeVisible({ timeout: 15_000 });
    await expect(ask).toContainText('Перейти до кімнати друга?');
    await roma.screenshot({ path: test.info().outputPath('ask-390.png') });
    await ask.getByRole('button', { name: 'Лишитися' }).click();
    await expect(ask).toHaveCount(0);
    await expect(roma.getByTestId('room-code')).toHaveText(romaCode);

    await roma.goto(`/r/${linaCode}`);
    await expect(ask).toBeVisible({ timeout: 15_000 });
    await ask.getByRole('button', { name: 'Перейти' }).click();
    await expect(roma.getByTestId('room-code')).toHaveText(linaCode, { timeout: 15_000 });
    // The guest stays in Roma's room, which now has a host of its own.
    await expect(guest.locator('[data-testid=seat][data-kind=member]')).toHaveCount(1);
  } finally {
    for (const c of contexts) await c.close();
  }
});

test('the own link in the own room changes nothing', async ({ browser }) => {
  const contexts: BrowserContext[] = [];
  try {
    const roma = await player(browser, contexts);
    const code = await createRoom(roma);
    await roma.goto(`/r/${code}`);
    await expect(roma.getByTestId('room-code')).toHaveText(code, { timeout: 15_000 });
    await expect(roma.getByTestId('link-ask')).toHaveCount(0);
  } finally {
    for (const c of contexts) await c.close();
  }
});

test('a running match stays and says why', async ({ browser }) => {
  const contexts: BrowserContext[] = [];
  try {
    const lina = await player(browser, contexts);
    const linaCode = await createRoom(lina);
    const roma = await player(browser, contexts);
    await roma.goto('/');
    await openPlay(roma);
    await roma.getByRole('button', { name: 'Почати з ботами' }).click();
    await expect(roma.locator('.role-card').first()).toBeVisible({ timeout: 20_000 });

    await roma.goto(`/r/${linaCode}`);
    await expect(roma.getByTestId('link-skipped')).toHaveText(
      'Твоя партія ще йде. Посилання друга відкрий, коли вона скінчиться',
      { timeout: 20_000 },
    );
    await expect(lina.locator('[data-testid=seat][data-kind=member]')).toHaveCount(1);
  } finally {
    for (const c of contexts) await c.close();
  }
});
