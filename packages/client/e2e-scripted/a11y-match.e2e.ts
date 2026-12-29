/**
 * Issue 108 (З770, WCAG 2.1 AA): axe finds no violation in a match: the role pick, the turn before the roll, the
 * holdings, the journal and the match menu, a trade draft, the build basket, the buy card, the auction, a debt and the
 * results, on a phone held upright (Ukrainian), sideways (English) and on a desktop (Ukrainian). The board's canvas is
 * hidden from assistive technology; its DOM twin, the «План» layer, is on the page and is checked with the rest.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { expectNoAxeViolations } from '../e2e/axe.ts';
import { SETTLED } from './settled.ts';

const HOOKS = 'http://127.0.0.1:3578/e2e';

const SCREENS = [
  { width: 360, height: 640, locale: 'uk' },
  { width: 844, height: 390, locale: 'en' },
  { width: 1440, height: 900, locale: 'uk' },
] as const;

const T = {
  uk: { bots: 'Почати з ботами', roll: 'Кинути', buy: /^Купити за /, toAuction: 'Не купувати' },
  en: { bots: 'Start with bots', roll: 'Roll', buy: /^Buy for /, toAuction: "Don't buy" },
} as const;

async function still(page: Page): Promise<void> {
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
}

/** The e2e server's ready-made states (packages/server/src/e2e-main.ts). */
async function hook(page: Page, name: 'build' | 'debt'): Promise<void> {
  const matchId = await page.evaluate(() => {
    const raw = sessionStorage.getItem('rollisle.seat') ?? localStorage.getItem('rollisle.seat');
    return raw === null ? '' : (JSON.parse(raw) as { matchId: string }).matchId;
  });
  const res = await page.request.post(`${HOOKS}/${name}`, { data: matchId });
  expect(await res.text()).toBe('ok');
}

/** A solo match without timers, at the role pick. */
async function solo(
  browser: Browser,
  { width, height, locale }: (typeof SCREENS)[number],
  run: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: width < 1024,
  });
  try {
    await context.addInitScript((l) => localStorage.setItem('rl.locale', l), locale);
    const page = await context.newPage();
    await page.goto('/');
    const hero = page.getByTestId('hub-play');
    await expect(hero.or(page.locator('.hub-side'))).toBeVisible({ timeout: 15_000 });
    if (await hero.isVisible()) await hero.click();
    await page.getByTestId('solo-notimers').click();
    await page.getByRole('button', { name: T[locale].bots }).click();
    await expect(page.locator('.role-card').first()).toBeVisible(SETTLED);
    await run(page);
  } finally {
    await context.close();
  }
}

for (const screen of SCREENS) {
  const label = `${screen.width}×${screen.height} ${screen.locale}`;
  const t = T[screen.locale];
  const desktop = screen.width >= 1024;

  test(`${label}: axe finds nothing from the role pick to the results`, async ({ browser }) => {
    test.setTimeout(150_000);
    await solo(browser, screen, async (page) => {
      const roll = page.getByRole('button', { name: t.roll, exact: true });
      await expectNoAxeViolations(page, 'role pick');
      await page.locator('.role-card').first().click();
      await expect(roll).toBeVisible(SETTLED);
      await still(page);
      await expectNoAxeViolations(page, 'before the roll');
      await roll.click();
      const buy = page.getByRole('button', { name: t.buy });
      await expect(buy).toBeVisible(SETTLED);
      await still(page);
      await expectNoAxeViolations(page, 'buy card');
      await page.getByRole('button', { name: t.toAuction }).click();
      await expect(page.getByTestId('auction')).toBeVisible(SETTLED);
      await still(page);
      await expectNoAxeViolations(page, 'auction');

      await page.getByTestId('menu-open').click();
      await expect(page.getByTestId('match-menu')).toBeVisible();
      await expectNoAxeViolations(page, 'match menu');
      await page
        .getByTestId('match-menu')
        .getByRole('button', { name: /^(Здатися|Surrender)$/ })
        .click();
      await expect(page.getByTestId('match-confirm-confirm')).toBeVisible();
      await expectNoAxeViolations(page, 'surrender question');
      await page.getByTestId('match-confirm-confirm').click();
      await expect(page.getByTestId('results')).toBeVisible(SETTLED);
      await expectNoAxeViolations(page, 'results');
    });
  });

  test(`${label}: axe finds nothing on the holdings, a build, a trade and a debt`, async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    await solo(browser, screen, async (page) => {
      await page.locator('.role-card').first().click();
      const roll = page.getByRole('button', { name: t.roll, exact: true });
      await expect(roll).toBeVisible(SETTLED);
      await still(page);
      await hook(page, 'build');
      await expect(page.locator('[data-key="build"]')).not.toHaveAttribute(
        'aria-disabled',
        'true',
        SETTLED,
      );
      await still(page);
      if (desktop) {
        await expectNoAxeViolations(page, 'holdings');
        await page.keyboard.press('KeyB');
      } else {
        for (const id of ['dock-property', 'dock-journal'] as const) {
          await page.getByTestId(id).click();
          await expect(page.getByTestId('match-sheet')).toBeVisible();
          await expectNoAxeViolations(page, id);
          await page.locator('.match-sheet .rl-ov-close').click();
        }
        await page.getByTestId('dock-build').click();
      }
      await expect(page.getByTestId('basket')).toBeVisible(SETTLED);
      await expectNoAxeViolations(page, 'build basket');
      if (!desktop) await page.locator('.match-sheet .rl-ov-close').click();

      await page.keyboard.press('KeyT');
      await expect(page.getByTestId('trade-draft')).toBeVisible(SETTLED);
      await expectNoAxeViolations(page, 'trade draft');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('trade-draft')).toHaveCount(0);

      await hook(page, 'debt');
      await roll.click();
      await expect(page.locator('.debt-card')).toBeVisible(SETTLED);
      await still(page);
      await expectNoAxeViolations(page, 'debt');
    });
  });
}
