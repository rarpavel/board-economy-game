/**
 * Postponed Low E04 (island audit r6 performance L1, spec §25 З572): on the desktop grid the clock's row grew when the
 * clock came and again when the last round's banner took its place, and each time the board's canvas was rebuilt and
 * the island jumped. The row keeps one height through the match.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const HOOK = 'http://127.0.0.1:3578/e2e/last-short';

for (const [width, height] of [
  [1440, 900],
  [1024, 640],
] as const) {
  test(`${width}×${height}: the board keeps its height from the role pick to the last round`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport: { width, height } });
    try {
      const page = await context.newPage();
      const boardHeight = (): Promise<number> =>
        page
          .locator('.match-area--board canvas')
          .first()
          .evaluate((c) => Math.round(c.getBoundingClientRect().height));
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      await expect(page.locator('.role-card').first()).toBeVisible(SETTLED);
      await expect(page.locator('.match-area--board canvas').first()).toBeVisible(SETTLED);
      const rolePick = await boardHeight();
      await page.locator('.role-card').first().click(SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-seat', '0', SETTLED);
      await expect(page.getByTestId('clock')).toBeVisible(SETTLED);
      await expect(page.getByRole('button', { name: 'Кинути', exact: true }).first()).toBeVisible(
        SETTLED,
      );
      const playing = await boardHeight();
      const matchId = await page.evaluate(() => {
        const raw =
          sessionStorage.getItem('rollisle.seat') ?? localStorage.getItem('rollisle.seat');
        return raw === null ? null : (JSON.parse(raw) as { matchId: string }).matchId;
      });
      const res = await page.request.post(HOOK, { data: matchId ?? '' });
      expect(await res.text()).toBe('ok');
      await expect(page.getByTestId('last-round')).toBeVisible(SETTLED);
      const lastRound = await boardHeight();
      expect({ rolePick, playing, lastRound }).toEqual({
        rolePick,
        playing: rolePick,
        lastRound: rolePick,
      });
    } finally {
      await context.close();
    }
  });
}
