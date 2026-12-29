/**
 * Scenario audit r3 group 7 H-1, H-2 (spec §25 З121): on a 360×640 phone every card that asks the player to act keeps
 * its title and its buttons on the screen at 100, 120, 140 and 150 % text, whose turn it is: only the middle of a card
 * scrolls. Two matches cover the cards and the turns:
 * - «Перша гра» (the newcomer moves first, the bots leave Поділля to them): the own buy card and auction, then each
 *   bot declines the same cell, so the next three auctions are in a bot's turn with «Хід: Бот N» in the bar.
 * - A room of two people and two bots: the host's auction seen by the friend, the host's offer to the friend, and on
 *   round 6 the friend's event card with a choice (every roll is 1 + 2, so the second seat draws card 2 on cell 18),
 *   which the host sees as the friend's compact card.
 * Each card first shows at 150 % (as it opens), then at 140, 120 and 100 %.
 */
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const PHONE = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true } as const;
/** The scale a card opens at comes first; the others are set while it is open. */
const SCALES = [150, 140, 120, 100] as const;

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

/**
 * At every scale: the card's title and every visible button of `buttons` (a selector in the match screen) wholly on
 * the screen and on top, and `middle` (what the card is about: the nominal, the offer, the card's text) at least
 * 20 px of it in view between them.
 */
async function expectCardClear(
  page: Page,
  name: string,
  card: Locator,
  buttons: string,
  middle?: Locator,
): Promise<void> {
  for (const scale of SCALES) {
    await setScale(page, scale);
    await expect(card, `${name} at ${scale} %`).toBeVisible();
    await expect
      .poll(() => hidden(card, buttons), { message: `${name} at ${scale} %` })
      .toEqual([]);
    if (middle !== undefined) {
      await expect
        .poll(() => seenHeight(middle), { message: `${name} at ${scale} %: middle in view` })
        .toBeGreaterThanOrEqual(20);
    }
  }
  await setScale(page, SCALES[0]);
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

test('first game on a 360×640 phone: buy card, own auction, auctions in a bot’s turn', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const contexts: BrowserContext[] = [];
  try {
    const page = await phone(browser, contexts, { fresh: true });
    await page.goto('/');
    await page.getByRole('button', { name: 'Українська' }).click();
    await page.getByTestId('birth-month').selectOption('3');
    await page.getByTestId('birth-year').selectOption('2000');
    await page.getByRole('button', { name: 'Далі' }).click();
    await page.getByRole('button', { name: 'Далі' }).click();
    await page.getByRole('button', { name: 'Так, почати навчальну партію' }).click();
    const match = page.getByTestId('match');
    await page
      .getByRole('button', { name: 'Кинути', exact: true })
      .first()
      .click({ timeout: 60_000 });

    const buy = page.locator('.buy-card');
    await expect(buy).toBeVisible(SETTLED);
    await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
    await expectCardClear(page, 'buy card', buy, '.buy-card button');
    await page.getByRole('button', { name: 'Не купувати' }).click();

    const auction = page.getByTestId('auction');
    const bids = '[data-testid=auction] button, .dock-bids button';
    for (const turn of ['own', 'Бот 2', 'Бот 3', 'Бот 4']) {
      await expect(auction).toBeVisible({ timeout: 30_000 });
      await expect(auction.getByRole('button', { name: 'Пас', exact: true })).toBeVisible();
      if (turn !== 'own') await expect(page.locator('.action-bar')).toContainText(turn);
      await expectCardClear(
        page,
        `auction (${turn})`,
        auction,
        bids,
        auction.locator('.auction-top'),
      );
      await auction.getByRole('button', { name: 'Пас', exact: true }).click();
      await expect(auction).toHaveCount(0, SETTLED);
    }
  } finally {
    for (const c of contexts) await c.close();
  }
});

test('a room of two on 360×640 phones: the friend’s auction, an offer, an event card with a choice', async ({
  browser,
}) => {
  test.setTimeout(300_000);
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

    // Round 1, the host's turn: no purchase, so both see the auction (the friend in another person's turn).
    await host.getByRole('button', { name: 'Кинути', exact: true }).click(SETTLED);
    await host.getByRole('button', { name: 'Не купувати' }).click(SETTLED);
    for (const [p, who] of [
      [friend, 'friend, host’s turn'],
      [host, 'host, own turn'],
    ] as const) {
      const auction = p.getByTestId('auction');
      await expect(auction).toBeVisible(SETTLED);
      await expectCardClear(
        p,
        `auction (${who})`,
        auction,
        '[data-testid=auction] button, .dock-bids button',
        auction.locator('.auction-top, .auction-lead').first(),
      );
    }
    for (const p of [host, friend]) {
      await p
        .getByTestId('auction')
        .getByRole('button', { name: 'Пас', exact: true })
        .click({ timeout: 5000 })
        .catch(() => undefined);
    }

    // The rest plays itself: each person rolls, buys what they can and ends the turn, until the friend's card.
    const choice = friend.getByTestId('choice-card');
    let offered = false;
    let bought = false;
    const deadline = Date.now() + 240_000;
    while (Date.now() < deadline && !(await choice.isVisible())) {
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
        // The host's first holding goes to the friend before the host's next roll: the friend's incoming card, in
        // the host's turn. «Кинути» stays on screen, pressed down (`data-sent`), while the board plays a roll already
        // sent; only a roll not yet sent is «before the roll» (a landing auction would hide the dock and queue the draft).
        const roll = host.getByRole('button', { name: 'Кинути', exact: true });
        if (
          p === host &&
          bought &&
          !offered &&
          (await roll.isVisible()) &&
          (await roll.getAttribute('data-sent').catch(() => 'gone')) === null
        ) {
          // The turn can move on between the check and the tap (a landing auction hides the dock): try again next
          // pass, as cards-tall-hud.e2e.ts does.
          const opened =
            (await host.getByRole('button', { name: 'Обмін', exact: true }).isVisible()) &&
            (await host
              .getByRole('button', { name: 'Обмін', exact: true })
              .click({ timeout: 5000 })
              .then(() => true)
              .catch(() => false));
          if (opened) {
            const draft = host.getByTestId('trade-draft');
            await expect(draft).toBeVisible(SETTLED);
            const holdings = draft.getByRole('group', { name: 'Даєш' }).locator('[data-cell]');
            if ((await holdings.count()) > 0) {
              await holdings.first().click();
              const label = (await holdings.first().textContent()) ?? '';
              await draft
                .getByTestId('trade-get-cash')
                .fill(String(Number(label.split('·')[1]?.replace(/\D/g, ''))));
              await draft.getByRole('button', { name: 'Надіслати' }).click();
              offered = true;
              const incoming = friend.getByTestId('trade-incoming');
              await expect(incoming).toBeVisible(SETTLED);
              await expectCardClear(
                friend,
                'incoming offer (host’s turn)',
                incoming,
                '[data-testid=trade-incoming] button',
                incoming.locator('.trade-terms'),
              );
              await incoming.getByRole('button', { name: 'Відхилити' }).click();
              await expect(incoming).toHaveCount(0, SETTLED);
            } else {
              await draft.getByRole('button', { name: 'Скасувати' }).click();
            }
          }
        }
        await tap(
          p.getByRole('button', {
            name: /^(Кинути|Кинути ще|Завершити хід|Сплатити.*)$/,
          }),
        );
      }
      await host.waitForTimeout(200);
    }
    await expect(choice).toBeVisible();
    await expectCardClear(
      friend,
      'choice (own turn)',
      choice,
      '[data-testid=choice-card] .choice-options button',
      choice.locator('.choice-top'),
    );
    const theirs = host.getByTestId('choice-card');
    await expect(theirs).toBeVisible();
    await expectCardClear(
      host,
      'choice (friend’s turn)',
      theirs,
      '[data-testid=choice-card] button',
    );
    expect(offered, 'the host made an offer').toBe(true);
  } finally {
    for (const c of contexts) await c.close();
  }
});
