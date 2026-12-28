/**
 * Scenario audit r6 group 7 M-1, UI re-audit r8 M3 and M4 (spec §25 З411): an incoming offer shows what one gives and
 * what one gets, and all three answers, on a phone upright and on its side, at 100–200 % text, with and without the
 * round's event line, in the own turn and in the own debt.
 *
 * A room of two: the e2e hook (/e2e/debt) gives the host holdings before the first roll and sets that roll to a debt;
 * the friend asks for one of the holdings for cash, before the roll or in the debt. The host's page is resized and its
 * text scaled in place.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { expectInView } from './inView.ts';
import { SETTLED } from './settled.ts';

/** The e2e server's hook port: its game port (playwright.config.ts SCRIPTED_SERVER_PORT) + 1000. */
const HOOK = 'http://127.0.0.1:3578/e2e/debt';
const SIZES = [
  { width: 640, height: 360 },
  { width: 844, height: 390 },
  { width: 360, height: 640 },
  { width: 360, height: 780 },
] as const;
const SCALES = [100, 120, 140, 150, 200] as const;
const OFFER = [
  '[data-testid=trade-incoming] .rib h3',
  '[data-testid=trade-incoming] .trade-columns > div:nth-child(1) > dt',
  '[data-testid=trade-incoming] .trade-columns > div:nth-child(1) .trade-item',
  '[data-testid=trade-incoming] .trade-columns > div:nth-child(2) > dt',
  '[data-testid=trade-incoming] .trade-columns > div:nth-child(2) .trade-cash',
  '[data-testid=trade-incoming] .trade-actions button',
];

async function setScale(page: Page, percent: number): Promise<void> {
  await page.evaluate((v) => {
    localStorage.setItem('rl.textScale', String(v));
    // The setting listens to `storage` (another tab's change): the page applies the scale as the menu would.
    window.dispatchEvent(new StorageEvent('storage', { key: 'rl.textScale' }));
  }, percent);
  await expect(page.locator('html')).toHaveAttribute(
    'style',
    new RegExp(`--text-scale: ${percent / 100}\\b`),
  );
}

async function phone(browser: Browser, contexts: BrowserContext[]): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  contexts.push(context);
  return context.newPage();
}

/**
 * A fresh offer when the last one is gone: one lives 30 s (tradeTtlSec), less than the whole matrix takes, and on a
 * slow runner less than one size's scales (CI 28.12: the card had gone at 150 %), so the check is before each scale.
 */
async function everySize(host: Page, friend: Page, when: string): Promise<void> {
  const page = host;
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const scale of SCALES) {
      if (!(await host.getByTestId('trade-incoming').isVisible())) await offer(host, friend);
      await setScale(page, scale);
      await expectInView(page, `${when}, ${size.width}×${size.height} at ${scale} %`, OFFER);
    }
  }
  await setScale(page, 100);
}

/** A room of two people on phones, the roles picked; the hook has set up the host's holdings and debt roll. */
async function room(
  browser: Browser,
  contexts: BrowserContext[],
): Promise<{ host: Page; friend: Page }> {
  const host = await phone(browser, contexts);
  await host.goto('/');
  await openPlay(host);
  await host.getByRole('button', { name: 'Створити кімнату' }).click();
  const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
  const friend = await phone(browser, contexts);
  await friend.goto('/');
  await openPlay(friend);
  await friend.getByRole('textbox', { name: 'Код кімнати' }).fill(code);
  await friend.getByRole('button', { name: 'Зайти' }).click();
  await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
  await host.getByRole('button', { name: 'Старт' }).click();
  // On a slow runner the room's role timer can give a role first and take the pick away under the click; the match
  // starting below is what counts.
  for (const p of [host, friend])
    await p
      .locator('.role-card')
      .first()
      .click({ timeout: 20_000 })
      .catch(async (e: unknown) => {
        if ((await p.locator('.role-card').count()) > 0) throw e;
      });
  const match = host.getByTestId('match');
  await expect(match).toHaveAttribute('data-seat', '0', { timeout: 20_000 });
  await expect(host.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible(SETTLED);
  const matchId = await host.evaluate(() => {
    const raw = localStorage.getItem('rollisle.seat') ?? sessionStorage.getItem('rollisle.seat');
    const seat: unknown = JSON.parse(raw ?? 'null');
    return typeof seat === 'object' && seat !== null && 'matchId' in seat
      ? String(seat.matchId)
      : null;
  });
  expect(matchId, 'the room’s match id').not.toBeNull();
  const res = await host.request.post(HOOK, { data: matchId ?? '' });
  expect(res.status(), await res.text()).toBe(200);
  await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
  return { host, friend };
}

/** The friend asks for the host's first holding for 100. */
async function offer(host: Page, friend: Page): Promise<void> {
  await friend.getByRole('button', { name: 'Обмін', exact: true }).click(SETTLED);
  const draft = friend.getByTestId('trade-draft');
  await draft.getByRole('group', { name: 'Отримуєш' }).locator('[data-cell]').first().click();
  await draft.getByTestId('trade-give-cash').fill('100');
  await draft.getByRole('button', { name: 'Надіслати' }).click();
  await expect(host.getByTestId('trade-incoming')).toBeVisible(SETTLED);
  await expect(host.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
}

test('an incoming offer in the own turn keeps both sides and its answers in view', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const contexts: BrowserContext[] = [];
  try {
    const { host, friend } = await room(browser, contexts);
    await offer(host, friend);
    await everySize(host, friend, 'own turn');
  } finally {
    for (const c of contexts) await c.close();
  }
});

test('an incoming offer in the own debt keeps both sides and its answers in view', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const contexts: BrowserContext[] = [];
  try {
    const { host, friend } = await room(browser, contexts);
    await host.getByRole('button', { name: 'Кинути', exact: true }).click();
    await expect(host.locator('.debt-card').first()).toBeVisible(SETTLED);
    await offer(host, friend);
    await expect(host.getByTestId('debt-back')).toBeVisible();
    await everySize(host, friend, 'own debt');
  } finally {
    for (const c of contexts) await c.close();
  }
});
