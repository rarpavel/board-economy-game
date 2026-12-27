/**
 * Scenario audit r6 group 7 H-2, H-3 and the player card (spec §25 З408–З410): a phone on its side (640×360) with
 * large text. The auction's «Пас», its high bid (or nominal) and timer and the raises are on the screen together;
 * «Завершити хід» beside «Можна ще будувати» keeps whole words; the player card stays inside the screen. The upright
 * 360×640 at 200 % is checked for the auction as well (the cards matrix saw the high bid there 30 % in view).
 *
 * «Можна ще будувати» needs a full group, which the scripted dice do not bring on cue: the test puts the button and its
 * caption into the dock's bar as ActionBar renders them.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { expectInView } from './inView.ts';
import { SETTLED } from './settled.ts';

const SIDE = { width: 640, height: 360 } as const;
const SCALES = [150, 175, 200] as const;

async function withPage(
  browser: Browser,
  size: { width: number; height: number },
  scale: number,
  run: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true });
  await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), String(scale));
  try {
    await run(await context.newPage());
  } finally {
    await context.close();
  }
}

/** A room of two, the role picked, the board settled before the first roll. */
async function toRoll(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
}

/** The first roll lands on a free property; «Не купувати» opens its auction with this player as a bidder. */
async function toAuction(page: Page): Promise<void> {
  const match = page.getByTestId('match');
  await page.getByRole('button', { name: 'Кинути', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Купити за / })).toBeVisible(SETTLED);
  await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
  await page.getByRole('button', { name: /^Не\s*купувати/ }).click();
  await expect(page.getByTestId('auction')).toBeVisible(SETTLED);
  await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
}

const AUCTION = [
  '[data-testid=auction] > .rib h3',
  '[data-testid=auction] .auction-top',
  '[data-testid=auction] .pass',
  '.auction-bids button',
];

for (const scale of SCALES) {
  test(`640×360 at ${scale} %: the auction's «Пас», high bid, timer and raises are on the screen`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    await withPage(browser, SIDE, scale, async (page) => {
      await toRoll(page);
      await toAuction(page);
      await expectInView(page, `auction ${scale} %`, AUCTION);
      const heights = await page
        .locator('[data-testid=auction] .pass, .auction-bids button')
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
      for (const h of heights)
        expect(h, 'a bid button is a 44 px target').toBeGreaterThanOrEqual(43.5);
    });
  });
}

test("360×640 at 200 %: the auction's high bid, timer and «Пас» are on the screen", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  await withPage(browser, { width: 360, height: 640 }, 200, async (page) => {
    await toRoll(page);
    await toAuction(page);
    await expectInView(page, 'auction 360×640 200 %', AUCTION);
  });
});

for (const scale of [120, ...SCALES]) {
  test(`640×360 at ${scale} %: «Завершити хід» keeps whole words, the player card stays on the screen`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    await withPage(browser, SIDE, scale, async (page) => {
      await toRoll(page);
      const words = await page.evaluate(() => {
        const bar = document.querySelector('.match-dock > .action-bar');
        if (bar === null) throw new Error('no action bar');
        // Hidden, not removed: React still owns them and may re-render the bar.
        for (const n of bar.querySelectorAll<HTMLElement>(':scope > :not(.timer)'))
          n.style.display = 'none';
        const end = document.createElement('button');
        end.type = 'button';
        end.dataset['e2eEnd'] = '';
        end.textContent = 'Завершити хід';
        const why = document.createElement('p');
        why.id = 'end-why';
        why.className = 'status end-why';
        why.textContent = 'Можна ще будувати';
        bar.append(end, why);
        // Each word's own width against the button's content box: a narrower button breaks the word.
        const probe = document.createElement('span');
        probe.style.whiteSpace = 'nowrap';
        end.append(probe);
        const widths = ['Завершити', 'хід'].map((w) => {
          probe.textContent = w;
          return probe.getBoundingClientRect().width;
        });
        probe.remove();
        const cs = getComputedStyle(end);
        const inner =
          end.getBoundingClientRect().width -
          parseFloat(cs.paddingLeft) -
          parseFloat(cs.paddingRight) -
          parseFloat(cs.borderLeftWidth) -
          parseFloat(cs.borderRightWidth);
        return { inner, widest: Math.max(...widths) };
      });
      expect(words.inner, 'the button is as wide as its longest word').toBeGreaterThanOrEqual(
        words.widest - 1,
      );
      await expect(page.locator('[data-e2e-end]')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.action-bar > .end-why')).toBeInViewport({ ratio: 1 });
      const endBox = await page.locator('[data-e2e-end]').boundingBox();
      const whyBox = await page.locator('.action-bar > .end-why').boundingBox();
      if (endBox === null || whyBox === null) throw new Error('end row is not laid out');
      expect(whyBox.y, 'the caption is under the button').toBeGreaterThanOrEqual(
        endBox.y + endBox.height - 1,
      );
      await page.locator('[data-e2e-end], #end-why').evaluateAll((els) => {
        for (const el of els) el.remove();
      });

      await page.locator('.players li:not(.you)').first().click();
      await expect(page.locator('.players li[data-open]')).toHaveCount(1);
      const card = page.locator('.players li[data-open] > .player-more');
      await expect(card).toBeInViewport({ ratio: 1 });
      const heights = await card
        .locator('button')
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
      for (const h of heights)
        expect(h, 'a card button is a 44 px target').toBeGreaterThanOrEqual(43.5);
    });
  });
}
