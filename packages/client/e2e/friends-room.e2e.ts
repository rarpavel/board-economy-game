/**
 * The everyday «З друзями» path with the hub's defaults (Pasha, 22.12): the host creates a room and sees open seats,
 * not bots; a friend on a new phone follows the shared link through onboarding into the room; another types the code;
 * everyone sees who is here and who starts; at «Старт» bots take only the seats still open. A 2-seat room says
 * «Кімната повна» to a third person.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } as const;

async function player(
  browser: Browser,
  contexts: BrowserContext[],
  options: Parameters<Browser['newContext']>[0] = {},
): Promise<Page> {
  const context = await browser.newContext(options);
  contexts.push(context);
  return context.newPage();
}

async function createRoom(host: Page): Promise<string> {
  await host.goto('/');
  await openPlay(host);
  await host.getByRole('button', { name: 'Створити кімнату' }).click();
  const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  return code;
}

async function joinByCode(page: Page, code: string): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('textbox', { name: 'Код кімнати' }).fill(code);
  await page.getByRole('button', { name: 'Ввести код' }).click();
}

test('default room: open seats wait for friends, link and code join, bots fill the rest at the start', async ({
  browser,
}) => {
  const contexts: BrowserContext[] = [];
  try {
    const host = await player(browser, contexts);
    const code = await createRoom(host);

    // A fresh room is not «full of bots»: the host and three open seats, with what to do next.
    await expect(host.getByTestId('seat')).toHaveCount(4);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(1);
    const open = host.locator('[data-testid=seat]:not([data-kind=member])');
    await expect(open).toHaveCount(3);
    await expect(open.first()).toContainText('Вільне місце');
    await expect(host.getByTestId('seats-list')).not.toContainText('Бот');
    await expect(host.getByTestId('room-invite')).toBeVisible();
    await expect(host.getByTestId('room-wait-host')).toHaveCount(0);

    // A new phone opens the shared link: onboarding, then straight into this room.
    const phone = await player(browser, contexts, {
      ...PHONE,
      storageState: { cookies: [], origins: [] },
    });
    await phone.goto(`/r/${code}`);
    await phone.getByRole('button', { name: 'Українська' }).click();
    await phone.getByTestId('birth-month').selectOption('3');
    await phone.getByTestId('birth-year').selectOption('2000');
    await phone.getByRole('button', { name: 'Далі' }).click();
    await expect(phone.getByRole('heading', { name: 'Як тебе звати в грі?' })).toBeVisible();
    await phone.getByRole('button', { name: 'Далі' }).click();
    await expect(phone.getByTestId('room-code')).toHaveText(code, { timeout: 15_000 });
    await expect(phone.getByTestId('room-wait-host')).toBeVisible();
    await expect(phone.getByRole('button', { name: 'Старт' })).toHaveCount(0);

    // A third friend types the code on the hub.
    const third = await player(browser, contexts);
    await joinByCode(third, code.toLowerCase());
    await expect(third.getByTestId('room-code')).toHaveText(code);

    for (const p of [host, phone, third]) {
      await expect(p.locator('[data-testid=seat][data-kind=member]')).toHaveCount(3);
      await expect(p.locator('[data-testid=seat]:not([data-kind=member])')).toHaveCount(1);
    }

    // «Старт»: the three people keep their seats, a bot takes the one still open.
    await host.getByRole('button', { name: 'Старт' }).click();
    const seats = new Set<string>();
    for (const p of [host, phone, third]) {
      const match = p.getByTestId('match');
      await expect(match).toHaveAttribute('data-seat', /^\d+$/, { timeout: 15_000 });
      seats.add((await match.getAttribute('data-seat')) ?? '');
    }
    expect(seats.size).toBe(3);
    await expect(host.getByTestId('player')).toHaveCount(4);
  } finally {
    for (const c of contexts) await c.close();
  }
});

test('a 2-seat room fills with two people; a third is told it is full', async ({ browser }) => {
  const contexts: BrowserContext[] = [];
  try {
    const host = await player(browser, contexts);
    await host.goto('/');
    await openPlay(host);
    const fewer = host.getByRole('button', { name: 'Місця −' });
    await fewer.click();
    await fewer.click();
    await expect(host.getByTestId('seats')).toHaveText('2');
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    await expect(host.getByTestId('seat')).toHaveCount(2);

    const friend = await player(browser, contexts, PHONE);
    await joinByCode(friend, code);
    await expect(friend.getByTestId('room-code')).toHaveText(code);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await expect(host.locator('[data-testid=seat]:not([data-kind=member])')).toHaveCount(0);

    const late = await player(browser, contexts);
    await joinByCode(late, code);
    await expect(late.getByTestId('notice')).toHaveText('Кімната повна');
  } finally {
    for (const c of contexts) await c.close();
  }
});
