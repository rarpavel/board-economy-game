/** #46: create a room, share the code, a second browser joins, the host starts, both get the match. */
import { expect, test, type Browser, type Page } from '@playwright/test';

/** Uncaught errors of every page; each test ends with none. */
const pageErrors: string[] = [];

async function newPlayer(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  return page;
}

test.afterEach(() => {
  expect(pageErrors.splice(0)).toEqual([]);
});

test('two browsers join the same room by link and code, the host starts', async ({ browser }) => {
  const host = await newPlayer(browser);
  await host.goto('/');
  await host.getByRole('button', { name: 'Створити кімнату' }).click();
  const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  // Default 4 seats: the host and three bots.
  await expect(host.getByTestId('seat')).toHaveCount(4);
  await expect(host.locator('[data-testid=seat][data-kind=bot]')).toHaveCount(3);

  // A reload in the waiting room keeps the seat (ADR 0006).
  await host.reload();
  await expect(host.getByTestId('room-code')).toHaveText(code);
  await expect(host.getByRole('button', { name: 'Старт' })).toHaveCount(1);
  await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(1);

  // Second player by invite link.
  const guest = await newPlayer(browser);
  await guest.goto(`/?room=${code}`);
  await expect(guest.getByTestId('room-code')).toHaveText(code);
  await expect(guest.getByRole('button', { name: 'Старт' })).toHaveCount(0);

  // Third player types the code.
  const third = await newPlayer(browser);
  await third.goto('/');
  await third.getByRole('textbox', { name: 'Код кімнати' }).fill(code.toLowerCase());
  await third.getByRole('button', { name: 'Ввести код' }).click();
  await expect(third.getByTestId('room-code')).toHaveText(code);

  for (const p of [host, guest, third]) {
    await expect(p.locator('[data-testid=seat][data-kind=member]')).toHaveCount(3);
  }

  await host.getByRole('button', { name: 'Старт' }).click();
  const seats = new Set<string>();
  for (const p of [host, guest, third]) {
    const match = p.getByTestId('match');
    await expect(match).toHaveAttribute('data-seat', /^\d+$/);
    seats.add((await match.getAttribute('data-seat')) ?? '');
    await expect(p.getByTestId('board-slot').locator('canvas')).toHaveCount(1);
  }
  expect(seats.size).toBe(3);

  // #49: the player panel shows every seat (3 people + 1 bot) with public cash.
  for (const p of [host, guest, third]) {
    await expect(p.getByTestId('player')).toHaveCount(4);
    await expect(p.getByTestId('cash').first()).toHaveText(/^\d[\d\s\u00a0\u202f]*$/);
  }

  // A reload rejoins the same seat with the stored token (ADR 0006).
  const before = await guest.getByTestId('match').getAttribute('data-seat');
  await guest.reload();
  await expect(guest.getByTestId('match')).toHaveAttribute('data-seat', before ?? '');
});

test('host kicks a member; a wrong code says so', async ({ browser }) => {
  const host = await newPlayer(browser);
  await host.goto('/');
  await host.getByRole('button', { name: 'Створити кімнату' }).click();
  const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';

  const guest = await newPlayer(browser);
  await guest.goto(`/?room=${code}`);
  await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);

  await host.getByRole('button', { name: 'Вигнати' }).click();
  await host.getByTestId('kick-confirm').click();
  await expect(guest.getByTestId('notice')).toHaveText('Тебе прибрали з кімнати');
  await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(1);

  const stranger = await newPlayer(browser);
  await stranger.goto('/?room=XXXXXX');
  await expect(stranger.getByTestId('notice')).toHaveText('Код невірний');
});
