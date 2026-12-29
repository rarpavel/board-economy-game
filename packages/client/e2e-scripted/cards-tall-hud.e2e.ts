/**
 * Scenario audit r4 groups 2–3 H-1 (spec §25 З127): the action cards of a 360×640 phone keep their title, their
 * buttons and the middle in view also when the HUD is taller: with the island's round event under the players (it is
 * on most of a match) and with the last round's plaque in place of the clock. Spec §25 З121 and its test
 * (action-cards-phone) covered the cards with an empty HUD; with the event line the incoming offer showed «Прийняти»
 * over its terms (26 px of them at 100 %, none at 150 %).
 *
 * The scripted dice draw no round event before the cards come, and a match reaches its last round only by the clock,
 * so the test puts those lines into the HUD as the match screen renders them (`.global-banner.hud-global`, the
 * `.rl-banner` in place of the clock): the layout under test is the cards' and the dock's. There are no offers in the
 * last round, so the offer is checked with the event line, the auction with both.
 */
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const PHONE = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true } as const;
/** The scale a card opens at comes first (as in action-cards-phone); the others are set while it is open. */
const SCALES = [150, 100, 120, 140, 200] as const;
/**
 * The least of a card's middle (the offer's terms, the auction's high bid) that stays in view, in px: the offer keeps
 * 96 px below large text and 60 px from 150 % (spec §25 З127).
 */
const MIDDLE = {
  offer: (scale: number): number => (scale < 150 ? 96 : 60),
  auction: (): number => 20,
} as const;

type Hud = 'event' | 'last round';

/** Puts the event line, or the last round's plaque in place of the clock, into the HUD as the match renders them. */
async function tallHud(page: Page, hud: readonly Hud[]): Promise<void> {
  await expect(page.getByTestId('clock')).toBeVisible(SETTLED);
  await page.evaluate((lines) => {
    const bar = document.querySelector('.match-hud');
    if (bar === null) throw new Error('no HUD');
    // A real event drawn meanwhile is that line already.
    if (lines.includes('event') && bar.querySelector('.hud-global') === null) {
      const p = document.createElement('p');
      p.className = 'global-banner hud-global';
      p.setAttribute('role', 'status');
      const title = document.createElement('strong');
      title.textContent = 'Ярмарок';
      p.append(title, ' · оренда +20 % на всі об’єкти · до кінця наступного раунду');
      bar.append(p);
    }
    if (lines.includes('last round')) {
      const clock = document.querySelector<HTMLElement>('[data-testid=clock]');
      if (clock === null) throw new Error('no clock');
      const p = document.createElement('p');
      p.className = 'rl-banner';
      p.textContent = 'Останній раунд · обміни закриті';
      clock.before(p);
      clock.style.display = 'none';
    }
  }, hud);
}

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

/**
 * What of `selectors` inside `card` is not wholly on the screen or lies under something else: each element's box
 * clipped by the viewport and every scrolling ancestor must keep all of its area, and its centre and four points near
 * its corners must reach it. Read in one go, since the bids change while the auction runs.
 */
async function hidden(card: Locator, selectors: string): Promise<string[]> {
  return card.evaluate((root, sel) => {
    const out: string[] = [];
    const scope = root.closest('.screen') ?? document;
    const els = [
      ...Array.from(root.querySelectorAll<HTMLElement>('.rib h3')).slice(0, 1),
      ...Array.from(scope.querySelectorAll<HTMLElement>(sel)).filter(
        (e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed',
      ),
    ];
    for (const e of els) {
      const r = e.getBoundingClientRect();
      let [l, t, rt, b] = [
        Math.max(r.left, 0),
        Math.max(r.top, 0),
        Math.min(r.right, innerWidth),
        Math.min(r.bottom, innerHeight),
      ];
      for (let a = e.parentElement; a !== null; a = a.parentElement) {
        if (
          getComputedStyle(a).overflowY === 'visible' &&
          getComputedStyle(a).overflowX === 'visible'
        )
          continue;
        const c = a.getBoundingClientRect();
        [l, t, rt, b] = [
          Math.max(l, c.left),
          Math.max(t, c.top),
          Math.min(rt, c.right),
          Math.min(b, c.bottom),
        ];
      }
      const name = `«${(e.textContent ?? '').trim().slice(0, 24)}»`;
      const area = r.width * r.height;
      const seen = Math.max(0, rt - l) * Math.max(0, b - t);
      if (area === 0 || seen < area - 1) {
        out.push(`${name} ${Math.round((100 * seen) / Math.max(area, 1))} % in view`);
        continue;
      }
      // Inside the rounded corners: hit testing follows the border radius.
      const d = Math.min(12, r.width / 4, r.height / 4);
      const points: [number, number][] = [
        [r.left + r.width / 2, r.top + r.height / 2],
        [r.left + d, r.top + d],
        [r.right - d, r.top + d],
        [r.left + d, r.bottom - d],
        [r.right - d, r.bottom - d],
      ];
      const over = points
        .map(([x, y]) => document.elementFromPoint(x, y))
        .filter((at) => at === null || !(e.contains(at) || at.contains(e)))
        .map((at) => (at === null ? 'nothing' : `${at.tagName.toLowerCase()}.${at.className}`));
      if (over.length > 0)
        out.push(`${name} covered at ${over.length} of 5 points by ${over.join(', ')}`);
    }
    return out;
  }, selectors);
}

/** How many px of the element's height are on the screen and on top, along a line a quarter in from its left edge. */
async function seenHeight(el: Locator): Promise<number> {
  return el.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const x = r.left + Math.min(24, r.width / 4);
    let seen = 0;
    for (let y = Math.max(0, r.top); y < Math.min(innerHeight, r.bottom); y += 2) {
      const at = document.elementFromPoint(x, y);
      if (at !== null && e.contains(at)) seen += 2;
    }
    return seen;
  });
}

async function phone(
  browser: import('@playwright/test').Browser,
  contexts: BrowserContext[],
  options: { fresh?: boolean } = {},
): Promise<Page> {
  const context = await browser.newContext({
    ...PHONE,
    ...(options.fresh === true ? { storageState: { cookies: [], origins: [] } } : {}),
  });
  contexts.push(context);
  await context.addInitScript((v) => {
    if (localStorage.getItem('rl.textScale') === null) localStorage.setItem('rl.textScale', v);
  }, String(SCALES[0]));
  return context.newPage();
}

async function expectClear(
  page: Page,
  name: string,
  card: Locator,
  buttons: string,
  middle: Locator,
  least: (scale: number) => number,
): Promise<void> {
  for (const scale of SCALES) {
    await setScale(page, scale);
    await expect(card, `${name} at ${scale} %`).toBeVisible();
    await expect
      .poll(() => hidden(card, buttons), { message: `${name} at ${scale} %` })
      .toEqual([]);
    await expect
      .poll(() => seenHeight(middle), { message: `${name} at ${scale} %: middle in view` })
      .toBeGreaterThanOrEqual(least(scale));
  }
  await setScale(page, SCALES[0]);
}

test('a room of two on 360×640 phones with a taller HUD: the friend’s auction and an offer', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const contexts: BrowserContext[] = [];
  try {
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
    await expect(friend.getByTestId('room-code')).toHaveText(code);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.getByRole('button', { name: 'Старт' }).click();
    // On a slow runner the room's role timer can give a role first and take the pick away under the click
    // (tails-in-view.e2e.ts taps the same way); the match starting below is what counts.
    for (const p of [host, friend])
      await p
        .locator('.role-card')
        .first()
        .click({ timeout: 20_000 })
        .catch(async (e: unknown) => {
          if ((await p.locator('.role-card').count()) > 0) throw e;
        });
    await expect(host.getByTestId('match')).toHaveAttribute('data-seat', '0', { timeout: 20_000 });
    await expect(friend.getByTestId('match')).toHaveAttribute('data-seat', '1');
    await tallHud(friend, ['event', 'last round']);

    // Round 1, the host's turn: no purchase, so the friend sees the auction in another person's turn.
    await host.getByRole('button', { name: 'Кинути', exact: true }).click(SETTLED);
    await host.getByRole('button', { name: 'Не купувати' }).click(SETTLED);
    const auction = friend.getByTestId('auction');
    await expect(auction).toBeVisible(SETTLED);
    await expectClear(
      friend,
      'auction, event and last round',
      auction,
      '[data-testid=auction] button, .dock-bids button',
      auction.locator('.auction-top, .auction-lead').first(),
      MIDDLE.auction,
    );
    for (const p of [host, friend]) {
      await p
        .getByTestId('auction')
        .getByRole('button', { name: 'Пас', exact: true })
        .click({ timeout: 5000 })
        .catch(() => undefined);
    }
    await friend.reload();
    await expect(friend.getByTestId('match')).toHaveAttribute('data-seat', '1', SETTLED);
    await tallHud(friend, ['event']);

    // Each person rolls, buys what they can and ends the turn, until the host owns a holding to offer.
    let offered = false;
    let bought = false;
    const deadline = Date.now() + 150_000;
    while (Date.now() < deadline && !offered) {
      for (const p of [host, friend]) {
        const tap = (l: Locator): Promise<void> =>
          l
            .first()
            .click({ timeout: 1000 })
            .catch(() => undefined);
        const buyNow = p.getByRole('button', { name: /^Купити за / });
        if (
          (await buyNow.isVisible()) &&
          (await buyNow.getAttribute('aria-disabled').catch(() => 'true')) !== 'true'
        ) {
          await tap(buyNow);
          if (p === host) bought = true;
          continue;
        }
        const pass = p.getByTestId('auction').getByRole('button', { name: 'Пас', exact: true });
        if (await pass.isVisible()) {
          await tap(pass);
          continue;
        }
        if (
          p === host &&
          bought &&
          (await host.getByRole('button', { name: 'Кинути', exact: true }).isVisible()) &&
          (await host.getByRole('button', { name: 'Обмін', exact: true }).isVisible())
        ) {
          // The turn can move on between the check and the tap (the room's turn clock): try again next pass.
          const opened = await host
            .getByRole('button', { name: 'Обмін', exact: true })
            .click({ timeout: 5000 })
            .then(() => true)
            .catch(() => false);
          if (!opened) continue;
          const draft = host.getByTestId('trade-draft');
          const holdings = draft.getByRole('group', { name: 'Даєш' }).locator('[data-cell]');
          // The draft's rows can come a moment after the tap on a slow runner.
          await holdings
            .first()
            .waitFor({ timeout: 5000 })
            .catch(() => undefined);
          if ((await holdings.count()) > 0) {
            await holdings.first().click();
            const label = (await holdings.first().textContent()) ?? '';
            await draft
              .getByTestId('trade-get-cash')
              .fill(String(Number(label.split('·')[1]?.replace(/\D/g, ''))));
            await draft.getByRole('button', { name: 'Надіслати' }).click();
            offered = true;
            break;
          }
          // The draft closes by itself when the turn moves on: nothing to cancel then.
          await tap(draft.getByRole('button', { name: 'Скасувати' }));
          await tap(host.getByRole('button', { name: 'Кинути', exact: true }));
          continue;
        }
        // An event card with a choice waits for the person: without a tap it holds the match for minutes.
        const card = p.getByRole('button', { name: /^Взяти \d/ });
        if (await card.isVisible()) {
          await tap(card);
          continue;
        }
        // Once the host has bought, «Кинути» is left to the offer above: this tap waits up to a second, so it would
        // roll a turn that has just begun before the draft is opened.
        await tap(
          p.getByRole('button', {
            name:
              p === host && bought
                ? /^(Кинути ще|Завершити хід|Сплатити.*)$/
                : /^(Кинути|Кинути ще|Завершити хід|Сплатити.*)$/,
          }),
        );
      }
      await host.waitForTimeout(200);
    }
    expect(offered, 'the host made an offer').toBe(true);
    const incoming = friend.getByTestId('trade-incoming');
    await expect(incoming).toBeVisible(SETTLED);
    await expectClear(
      friend,
      'incoming offer, event',
      incoming,
      '[data-testid=trade-incoming] button',
      incoming.locator('.trade-terms'),
      MIDDLE.offer,
    );
  } finally {
    for (const c of contexts) await c.close();
  }
});
