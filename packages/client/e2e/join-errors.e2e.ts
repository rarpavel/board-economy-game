/**
 * Scenario audit r1 H-3, H-5, M-5: a refused code join on a 360×640 phone keeps the «Грати» sheet open with the
 * reason right under the field, so one wrong letter is fixed in place; each refusal says what really happened.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

const PHONE = { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true };

async function page(browser: Browser, contexts: BrowserContext[], small = false): Promise<Page> {
  const context = await browser.newContext(small ? PHONE : {});
  contexts.push(context);
  return context.newPage();
}

test('a wrong code on a small phone: the reason under the field, fix it in place and get in', async ({
  browser,
}) => {
  const contexts: BrowserContext[] = [];
  try {
    const host = await page(browser, contexts);
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = ((await host.getByTestId('room-code').textContent()) ?? '').trim();
    expect(code).toHaveLength(6);

    const guest = await page(browser, contexts, true);
    await guest.goto('/');
    await openPlay(guest);
    const field = guest.getByRole('textbox', { name: 'Код кімнати' });
    // One letter off: still a well-formed code of no room.
    const wrong = code.slice(0, 5) + (code[5] === 'A' ? 'B' : 'A');
    await field.fill(wrong);
    await guest.getByRole('button', { name: 'Ввести код' }).click();
    const sheet = guest.getByTestId('play-sheet');
    const error = sheet.getByTestId('notice');
    await expect(error).toHaveText('Кімнати з таким кодом немає. Код друга вводять у «Друзях»');
    await expect(error).toBeInViewport();
    await expect(field).toHaveValue(wrong);

    await field.fill(code);
    await guest.getByRole('button', { name: 'Ввести код' }).click();
    await expect(guest.getByTestId('room-code')).toHaveText(code);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
  } finally {
    for (const c of contexts) await c.close();
  }
});

test('a link to a room that is gone says so, not «wrong code»', async ({ browser }) => {
  const contexts: BrowserContext[] = [];
  try {
    const p = await page(browser, contexts, true);
    await p.goto('/r/KQTY9X');
    await expect(p.getByTestId('notice')).toHaveText(
      'Цієї кімнати вже немає. Попроси в друга новий код',
    );
  } finally {
    for (const c of contexts) await c.close();
  }
});
