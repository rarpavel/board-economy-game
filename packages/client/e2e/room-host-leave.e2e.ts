/**
 * Scenario audit r1 M-7, M-8: the host's «Вийти» asks first and names the next host, who is told; a removed guest
 * cannot come back with the code (D275).
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function page(browser: Browser, contexts: BrowserContext[]): Promise<Page> {
  const c = await browser.newContext();
  contexts.push(c);
  return c.newPage();
}

async function createRoom(host: Page): Promise<string> {
  await host.goto('/');
  await openPlay(host);
  await host.getByRole('button', { name: 'Створити кімнату' }).click();
  return ((await host.getByTestId('room-code').textContent()) ?? '').trim();
}

test('the host leaves after a question; the guest is told they host now', async ({ browser }) => {
  const contexts: BrowserContext[] = [];
  try {
    const host = await page(browser, contexts);
    const code = await createRoom(host);
    const guest = await page(browser, contexts);
    await guest.goto(`/r/${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);

    await host.getByRole('button', { name: 'Вийти' }).click();
    const ask = host.getByTestId('leave-room');
    await expect(ask).toContainText('Вийти з кімнати?');
    await expect(ask).toContainText(/Хостом стане .+/);
    await host.getByTestId('leave-room-confirm').click();

    await expect(guest.getByTestId('room-now-host')).toHaveText(
      'Тепер ти хост: натисни «Старт», коли всі зберуться',
    );
    await expect(guest.getByRole('button', { name: 'Старт' })).toBeVisible();
  } finally {
    for (const c of contexts) await c.close();
  }
});

test('a removed guest cannot come back with the code', async ({ browser }) => {
  const contexts: BrowserContext[] = [];
  try {
    const host = await page(browser, contexts);
    const code = await createRoom(host);
    const guest = await page(browser, contexts);
    await guest.goto(`/r/${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.getByRole('button', { name: 'Вигнати' }).click();
    await host.getByTestId('kick-confirm').click();
    await expect(guest.getByTestId('notice')).toHaveText('Тебе прибрали з кімнати');

    await guest.goto(`/r/${code}`);
    await expect(guest.getByTestId('notice')).toHaveText('Тебе прибрали з кімнати');
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(1);
  } finally {
    for (const c of contexts) await c.close();
  }
});
