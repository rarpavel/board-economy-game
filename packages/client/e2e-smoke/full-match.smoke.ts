/**
 * #57: two people and two bots play a 15-minute match to the results. Each person follows a simple script: take
 * the first role, roll, buy what it can, pass in auctions, take the first open option of a card, pay a debt when it
 * can and end the turn. Anything else (trades, a debt it cannot pay) is left to the room's timers.
 */
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

const MATCH_LIMIT_MIN = 15;
const DEFAULT_LIMIT_MIN = 40;
const LIMIT_STEP_MIN = 5;

interface Player {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly errors: string[];
}

async function newPlayer(browser: Browser): Promise<Player> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  return { context, page, errors };
}

/** The scripted moves, most specific first; at most one is clicked per pass. */
function moves(page: Page): Locator[] {
  const choice = page
    .getByTestId('choice-card')
    .locator('button:not([aria-disabled=true]):not([disabled])');
  return [
    page.locator('.role-card').first(),
    page.getByTestId('auction').getByRole('button', { name: 'Пас', exact: true }),
    choice.first(),
    page.getByTestId('debt').getByRole('button', { name: 'Сплатити', exact: true }),
    page.getByRole('button', { name: 'Кинути на дубль', exact: true }),
    page.getByRole('button', { name: /^Купити за / }),
    page.getByRole('button', { name: /^Кинути( ще)?$/ }),
    page.getByRole('button', { name: 'Завершити хід', exact: true }),
  ];
}

/** One pass of the script: click the first visible, enabled move. Clicks race the server state, so misses are fine. */
async function step(page: Page): Promise<void> {
  for (const move of moves(page)) {
    const target = move.first();
    if (!(await target.isVisible().catch(() => false))) continue;
    if (!(await target.isEnabled().catch(() => false))) continue;
    if ((await target.getAttribute('aria-disabled').catch(() => null)) === 'true') continue;
    await target.click({ timeout: 1_000 }).catch(() => undefined);
    return;
  }
}

test('two people and two bots play a 15-minute match to the results', async ({ browser }) => {
  const host = await newPlayer(browser);
  const guest = await newPlayer(browser);
  try {
    await host.page.goto('/');
    await openPlay(host.page);
    // Menus clarity audit r1 H1: «Годинник партії» starts at the room's real default (20 min for a newcomer, D143).
    const fewer = host.page.getByRole('button', { name: 'Годинник партії −' });
    for (let m = DEFAULT_LIMIT_MIN; m > MATCH_LIMIT_MIN; m -= LIMIT_STEP_MIN) {
      if ((await host.page.getByTestId('limit').textContent()) === `${MATCH_LIMIT_MIN} хв`) break;
      await fewer.click();
    }
    await expect(host.page.getByTestId('limit')).toHaveText(`${MATCH_LIMIT_MIN} хв`);
    await expect(host.page.getByTestId('seats')).toHaveText('4');
    await host.page.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.page.getByTestId('room-code').textContent())?.trim() ?? '';
    expect(code).toMatch(/^[A-Z0-9]{6}$/);

    await guest.page.goto(`/?room=${code}`);
    await expect(guest.page.getByTestId('room-code')).toHaveText(code);
    for (const p of [host.page, guest.page]) {
      await expect(p.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
      // The empty seats are free until «Старт», then bots take them.
      await expect(p.locator('[data-testid=seat][data-kind=free]')).toHaveCount(2);
    }
    await host.page.getByRole('button', { name: 'Старт' }).click();
    for (const p of [host.page, guest.page]) {
      await expect(p.getByTestId('match')).toHaveAttribute('data-seat', /^\d+$/);
    }

    // Play until both see the results; the test timeout bounds the loop.
    const done = async (p: Page): Promise<boolean> =>
      p
        .getByTestId('results')
        .isVisible()
        .catch(() => false);
    for (;;) {
      const [hostDone, guestDone] = await Promise.all([done(host.page), done(guest.page)]);
      if (hostDone && guestDone) break;
      await Promise.all([hostDone ? null : step(host.page), guestDone ? null : step(guest.page)]);
      await host.page.waitForTimeout(250);
    }

    for (const p of [host.page, guest.page]) {
      await expect(p.getByTestId('result-row')).toHaveCount(4);
    }
    expect([...host.errors, ...guest.errors]).toEqual([]);
  } finally {
    await host.context.close();
    await guest.context.close();
  }
});
