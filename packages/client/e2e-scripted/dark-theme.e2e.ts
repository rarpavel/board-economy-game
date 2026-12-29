/**
 * Spec §25 З920: the player turns the dark theme on in Settings and it stays after a reload; axe finds no violation
 * (WCAG 2.1 AA) in the hub, its screens, the room and a match, and the look matches its own baselines (the light ones
 * are untouched). Text on gradients, which axe cannot decide, is measured as drawn.
 */
import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations } from '../e2e/axe.ts';
import { openPlay } from '../e2e/hub.ts';
import { renderedContrast } from './contrast.ts';
import { stubApi } from './menuApi.ts';
import { SETTLED } from './settled.ts';

const AA = 4.5;
const OPTIONS = { maxDiffPixelRatio: 0.002, animations: 'disabled' } as const;
/** What changes on its own, as in desktop-baselines. */
const STYLE = 'canvas, [data-testid="clock"], .timer, .zapas { visibility: hidden !important; }';

const T = {
  uk: {
    dark: 'Темна',
    room: 'Створити кімнату',
    roll: 'Кинути',
    buy: /^Купити за /,
    seats: 'Місця −',
  },
  en: { dark: 'Dark', room: 'Create a room', roll: 'Roll', buy: /^Buy for /, seats: 'Seats −' },
} as const;

async function pictures(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    [...document.images].every((i) => i.complete && i.naturalWidth > 0),
  );
}

for (const { width, height, locale } of [
  { width: 360, height: 640, locale: 'uk' },
  { width: 1440, height: 900, locale: 'en' },
] as const) {
  test(`${width}×${height} ${locale}: the dark theme is readable everywhere`, async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const t = T[locale];
    const size = `${width}x${height}`;
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: width < 1024,
      colorScheme: 'dark',
    });
    try {
      await context.addInitScript((l) => {
        localStorage.setItem('rl.locale', l);
        localStorage.setItem('rollisle.session', 'e2e-token');
      }, locale);
      const page = await context.newPage();
      await stubApi(page);
      const root = page.locator('html');
      await page.goto('/');
      await page.getByTestId('open-settings').click();
      // Light until chosen, also on a dark system.
      await expect(root).not.toHaveAttribute('data-theme');
      const row = page.getByTestId('theme-setting');
      await row.getByRole('combobox').click();
      await page.getByRole('option', { name: t.dark, exact: true }).click();
      await expect(root).toHaveAttribute('data-theme', 'dark');
      await page.reload();
      await expect(root).toHaveAttribute('data-theme', 'dark');
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeVisible();
      await expectNoAxeViolations(page, 'hub');

      for (const [screen, shown] of [
        ['friends', 'friend'],
        ['league', 'league-row'],
        ['skins', 'skins-list'],
        ['profile', 'goal'],
        ['settings', 'settings'],
      ] as const) {
        await page.getByTestId(`open-${screen}`).click();
        await expect(page.getByTestId(shown).first()).toBeVisible();
        await expectNoAxeViolations(page, screen);
        if (screen === 'settings') {
          await pictures(page);
          await expect(page).toHaveScreenshot(`dark-settings-${size}.png`, OPTIONS);
        }
        await page.keyboard.press('Escape');
        await expect(page.getByTestId(shown)).toHaveCount(0);
      }

      await openPlay(page);
      await expectNoAxeViolations(page, 'ways to play');
      await page.getByRole('button', { name: t.seats }).click();
      await page.getByRole('button', { name: t.seats }).click();
      await page.getByRole('button', { name: t.room }).click();
      await expect(page.getByTestId('room-start')).toBeVisible();
      await expectNoAxeViolations(page, 'waiting room');
      await page.getByTestId('room-start').click();

      await page.addStyleTag({ content: STYLE });
      await expect(page.locator('.role-card').first()).toBeVisible(SETTLED);
      await expectNoAxeViolations(page, 'role pick');
      expect(
        await renderedContrast(page.locator('.role-card strong, .role-card h3').first()),
        'role name on its card',
      ).toBeGreaterThanOrEqual(AA);
      await page.locator('.role-card').first().click();

      const match = page.getByTestId('match');
      const roll = page.getByRole('button', { name: t.roll, exact: true });
      await expect(roll).toBeVisible(SETTLED);
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
      await expectNoAxeViolations(page, 'before the roll');
      await roll.click();
      const buy = page.getByRole('button', { name: t.buy });
      await expect(buy).toBeVisible(SETTLED);
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
      await expect(page.getByTestId('turn-banner')).toHaveCount(0, SETTLED);
      await pictures(page);
      await expectNoAxeViolations(page, 'buy card');
      expect(await renderedContrast(buy), 'the buy button').toBeGreaterThanOrEqual(AA);
      await expect(page).toHaveScreenshot(`dark-buy-${size}.png`, OPTIONS);

      await page.getByTestId('menu-open').click();
      await expect(page.getByTestId('match-menu')).toBeVisible();
      await expectNoAxeViolations(page, 'match menu');
      await page
        .getByTestId('match-menu')
        .getByRole('button', { name: /^(Здатися|Surrender)$/ })
        .click();
      await page.getByTestId('match-confirm-confirm').click();
      await expect(page.getByTestId('results')).toBeVisible(SETTLED);
      await expectNoAxeViolations(page, 'results');
    } finally {
      await context.close();
    }
  });
}
