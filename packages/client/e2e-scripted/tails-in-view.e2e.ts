/**
 * Postponed Lows of the UI re-audit r9 and the scenario audit r5 group 4 (spec §25 З471–З474): what the player must
 * see and press stays wholly in view.
 * - З471 I03: an incoming offer in the side panel of a low window keeps what one gets over its answers (1024×640,
 *   1366×650 at 140 and 200 %).
 * - З471 I02: on a tablet upright at 200 % «Почати з …» in a bot's turn is not scrolled under the auction card.
 * - З472 I05: on a 768 px tablet at 200 % the room's code and its buttons keep inside the code card.
 * - З473 G16: on a 360×640 phone a person's card shows «Інша скарга» without a scroll.
 * - З474 I04: on 1440×900 a hint's button holds its label (the button is put into the panel as HintCard renders it,
 *   since the trade hint needs a holding the scripted dice do not give at once).
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { blocked, expectInView } from './inView.ts';
import { SETTLED } from './settled.ts';

/** The e2e server's hook port: its game port (playwright.config.ts SCRIPTED_SERVER_PORT) + 1000. */
const HOOK = 'http://127.0.0.1:3578/e2e/debt';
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
    window.dispatchEvent(new StorageEvent('storage', { key: 'rl.textScale' }));
  }, percent);
  await expect(page.locator('html')).toHaveAttribute(
    'style',
    new RegExp(`--text-scale: ${percent / 100}\\b`),
  );
}

async function page(
  browser: Browser,
  contexts: BrowserContext[],
  viewport: { width: number; height: number },
  phone = false,
): Promise<Page> {
  const context = await browser.newContext({
    viewport,
    ...(phone ? { isMobile: true, hasTouch: true } : {}),
  });
  contexts.push(context);
  return context.newPage();
}

/** A room of two people, the roles picked: the host on `host`, the friend on a phone. */
async function room(
  browser: Browser,
  contexts: BrowserContext[],
  host: Page,
  hook: boolean,
): Promise<Page> {
  await host.goto('/');
  await openPlay(host);
  await host.getByRole('button', { name: 'Створити кімнату' }).click();
  const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
  const friend = await page(browser, contexts, { width: 390, height: 844 }, true);
  await friend.goto('/');
  await openPlay(friend);
  await friend.getByRole('textbox', { name: 'Код кімнати' }).fill(code);
  await friend.getByRole('button', { name: 'Зайти' }).click();
  await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
  await host.getByRole('button', { name: 'Старт' }).click();
  // On a slow runner the room's role timer can give a role first and take the pick away under the click
  // (cards-matrix-text.e2e.ts taps the same way); the match starting below is what counts.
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
  if (hook) {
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
  }
  await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
  return friend;
}

/** The friend asks for the host's first holding for 100 (an offer lives 30 s, so one per check). */
async function offer(host: Page, friend: Page): Promise<void> {
  if (await host.getByTestId('trade-incoming').isVisible()) return;
  await friend.getByRole('button', { name: 'Обмін', exact: true }).click(SETTLED);
  const draft = friend.getByTestId('trade-draft');
  await draft.getByRole('group', { name: 'Отримуєш' }).locator('[data-cell]').first().click();
  await draft.getByTestId('trade-give-cash').fill('100');
  await draft.getByRole('button', { name: 'Надіслати' }).click();
  await expect(host.getByTestId('trade-incoming')).toBeVisible(SETTLED);
  await expect(host.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
}

test('З471 I03, З474 I04: an offer on a low window keeps its terms over the answers; a hint holds its label', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const contexts: BrowserContext[] = [];
  try {
    const host = await page(browser, contexts, { width: 1024, height: 640 });
    const friend = await room(browser, contexts, host, true);
    for (const size of [
      { width: 1024, height: 640 },
      { width: 1366, height: 650 },
    ]) {
      await host.setViewportSize(size);
      for (const scale of [140, 200]) {
        await offer(host, friend);
        await setScale(host, scale);
        await expectInView(host, `offer, ${size.width}×${size.height} at ${scale} %`, OFFER);
      }
    }
    await setScale(host, 100);
    await host.setViewportSize({ width: 1440, height: 900 });
    await host.getByRole('tab', { name: 'Хід' }).click();
    await host.evaluate(() => {
      const panel = document.querySelector('[data-testid=panel-turn]');
      if (panel === null) throw new Error('no turn panel');
      const aside = document.createElement('aside');
      aside.className = 'hint-card';
      aside.dataset.testid = 'hint-test';
      const p = document.createElement('p');
      p.textContent = 'Збери групу: рента ×2 і можна будувати';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rl-btn2';
      b.textContent = 'Оля: запропонувати 70 за «Яблуневий хутір»';
      aside.append(p, b);
      panel.prepend(aside);
    });
    const fits = await host
      .getByTestId('hint-test')
      .locator('button')
      .evaluate((b) => b.scrollWidth <= b.clientWidth + 1);
    expect(fits, 'the hint’s label inside its button').toBe(true);
  } finally {
    for (const c of contexts) await c.close();
  }
});

test('З473 G16: on a 360×640 phone a person’s card shows «Інша скарга» without a scroll', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const contexts: BrowserContext[] = [];
  try {
    const host = await page(browser, contexts, { width: 360, height: 640 }, true);
    await room(browser, contexts, host, false);
    await host.locator('.avatar-menu').nth(1).click();
    await expect(host.getByTestId('report-more')).toBeVisible();
    await expect
      .poll(() => blocked(host, ['[data-testid=report-more]', '[data-testid=report]']))
      .toEqual([]);
  } finally {
    for (const c of contexts) await c.close();
  }
});

test('З472 I05: on a 768 px tablet at 200 % the room’s code and buttons keep inside the code card', async ({
  browser,
}) => {
  const contexts: BrowserContext[] = [];
  try {
    const host = await page(browser, contexts, { width: 768, height: 1024 });
    await host.goto('/');
    await setScale(host, 200);
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    await expect(host.getByTestId('room-code')).toBeVisible();
    const out = await host.evaluate(() => {
      const card = document.querySelector('.wr-code')?.getBoundingClientRect();
      if (card === undefined) return ['no code card'];
      return [
        ...document.querySelectorAll<HTMLElement>(
          '[data-testid=room-code], .room-code-actions button',
        ),
      ]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return (
            r.left < card.left - 0.5 ||
            r.right > card.right + 0.5 ||
            e.scrollWidth > e.clientWidth + 1
          );
        })
        .map((e) => (e.textContent ?? '').trim());
    });
    expect(out).toEqual([]);
  } finally {
    for (const c of contexts) await c.close();
  }
});

test('З471 I02: on a tablet upright at 200 % «Почати з …» in a bot’s turn stays in view', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({
    viewport: { width: 768, height: 1024 },
    isMobile: true,
    hasTouch: true,
    storageState: { cookies: [], origins: [] },
  });
  await context.addInitScript(() => localStorage.setItem('rl.textScale', '200'));
  try {
    const p = await context.newPage();
    await p.goto('/');
    await p.getByRole('button', { name: 'Українська' }).click();
    await p.getByTestId('birth-month').selectOption('3');
    await p.getByTestId('birth-year').selectOption('2000');
    await p.getByRole('button', { name: 'Далі' }).click();
    await p.getByRole('button', { name: 'Далі' }).click();
    await p.getByRole('button', { name: 'Так, почати навчальну партію' }).click();
    await p.getByRole('button', { name: 'Кинути', exact: true }).first().click({ timeout: 60_000 });
    await expect(p.locator('.buy-card')).toBeVisible(SETTLED);
    await p.getByRole('button', { name: 'Не купувати' }).click();
    const auction = p.getByTestId('auction');
    // The own auction, then the first in a bot's turn («Хід: Бот 2» under the bids).
    for (const turn of ['own', 'Бот 2']) {
      await expect(auction).toBeVisible({ timeout: 30_000 });
      if (turn !== 'own') await expect(p.locator('.action-bar')).toContainText(turn);
      await expect
        .poll(() => blocked(p, ['.auction-bids.docked > .rl-cta:not(.bid)']), {
          message: `«Почати з …» (${turn})`,
        })
        .toEqual([]);
      await auction.getByRole('button', { name: 'Пас', exact: true }).click();
      await expect(auction).toHaveCount(0, SETTLED);
    }
  } finally {
    await context.close();
  }
});
