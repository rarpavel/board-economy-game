/** The other person: a desktop Chromium on the machine itself, a player of the same server. */
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { API, SITE } from './addresses.ts';

export interface Friend {
  readonly page: Page;
  readonly close: () => Promise<void>;
}

export async function newFriend(name: string): Promise<Friend> {
  const browser: Browser = await chromium.launch();
  const page = await (await browser.newContext({ locale: 'uk-UA' })).newPage();
  page.on('pageerror', (e) => console.log(`${name}: ${e.message}`));
  await page.goto(SITE);
  await firstSteps(page);
  await expect(page.locator('.hub-side')).toBeVisible({ timeout: 30_000 });
  return { page, close: () => browser.close() };
}

/** Language, age, name, as a new player; ends on the hub or, by an invite link, in the friend's room. */
export async function firstSteps(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Українська' }).click();
  await page.getByTestId('birth-month').selectOption('3');
  await page.getByTestId('birth-year').selectOption('2000');
  await page.getByRole('button', { name: 'Далі' }).click();
  await page.getByTestId('nick').waitFor();
  await page.getByRole('button', { name: 'Далі' }).click();
}

export const tokenOf = (page: Page): Promise<string> =>
  page.evaluate(() => localStorage.getItem('rollisle.session') ?? '');

async function api(token: string, method: string, path: string, body?: unknown): Promise<unknown> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`);
  return text === '' ? null : (JSON.parse(text) as unknown);
}

/** The two become friends; the screens of it are tested in e2e-db/friends.e2e.ts. */
export async function befriend(a: string, b: string): Promise<void> {
  const { code } = (await api(b, 'GET', '/api/friends')) as { code: string };
  await api(a, 'POST', '/api/friends/requests', { source: 'code', code });
  const { requests } = (await api(b, 'GET', '/api/inbox')) as { requests: { id: string }[] };
  await api(b, 'POST', `/api/friends/requests/${requests[0]?.id ?? ''}/accept`);
}

/** The hub: by the screen's own way out where it has one (a reload brings the results or the room back). */
export async function toHub(page: Page): Promise<void> {
  const hub = page.getByTestId('hub-play').or(page.locator('.hub-side')).first();
  const out = page.getByRole('button', { name: /^(На головну|Вийти)$/ }).last();
  for (let i = 0; i < 20 && !(await hub.isVisible()); i++) {
    if (await out.isVisible()) await out.click({ timeout: 3_000 }).catch(() => undefined);
    else if (i % 5 === 4) await page.goto(SITE);
    await page.waitForTimeout(1_000);
  }
  await expect(hub).toBeVisible();
}

/** A room of two from the hub; its code. */
export async function openRoom(page: Page, limitMin?: number): Promise<string> {
  for (let i = 0; i < 3 && (await page.getByTestId('seats').textContent()) !== '2'; i++)
    await page.getByRole('button', { name: 'Місця −' }).click();
  await expect(page.getByTestId('seats')).toHaveText('2');
  if (limitMin !== undefined) {
    const fewer = page.getByRole('button', { name: 'Годинник партії −' });
    for (let i = 0; i < 12; i++) {
      if ((await page.getByTestId('limit').textContent()) === `${limitMin} хв`) break;
      await fewer.click();
    }
    await expect(page.getByTestId('limit')).toHaveText(`${limitMin} хв`);
  }
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await expect(page.getByTestId('room-code')).toHaveText(/^[A-Z0-9]{6}$/, { timeout: 20_000 });
  return (await page.getByTestId('room-code').textContent())?.trim() ?? '';
}

/** «Запросити» beside the friend in the waiting room. */
export async function inviteFriend(page: Page): Promise<void> {
  const row = page.getByTestId('room-friends').locator('[data-friend]').first();
  await row.getByTestId('room-friend-invite').click();
  await expect(row.getByTestId('room-friend-invited')).toHaveText('Запрошення надіслано');
}

export const membersOf = (page: Page) => page.locator('[data-testid=seat][data-kind=member]');

/** One move of a simple player: the first open thing to press, most urgent first; false when there is none. */
export async function move(page: Page): Promise<boolean> {
  const open = 'button:not([aria-disabled=true]):not([disabled])';
  const moves = [
    page.locator('.role-card').first(),
    page.getByTestId('auction').getByRole('button', { name: 'Пас', exact: true }),
    page.getByTestId('choice-card').locator(open).first(),
    page.getByTestId('debt').getByRole('button', { name: 'Сплатити', exact: true }),
    page.getByRole('button', { name: 'Кинути на дубль', exact: true }),
    page.getByRole('button', { name: /^Купити за / }),
    page.getByRole('button', { name: /^Кинути( ще)?$/ }),
    page.getByRole('button', { name: 'Завершити хід', exact: true }),
  ];
  for (const m of moves) {
    const target = m.first();
    if (!(await target.isVisible().catch(() => false))) continue;
    if (!(await target.isEnabled().catch(() => false))) continue;
    if ((await target.getAttribute('aria-disabled').catch(() => null)) === 'true') continue;
    await target.click({ timeout: 2_000 }).catch(() => undefined);
    return true;
  }
  return false;
}
