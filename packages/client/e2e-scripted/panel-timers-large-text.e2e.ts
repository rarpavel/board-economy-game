/**
 * UI re-audit r9 M3, M4 (spec §25 З416): with large text on a laptop the sticky row of bids or options rose over the top
 * of the card in the side panel, and the timer went under it: the choice card on 1366×650 at 200 %, the auction (with
 * its nominal) on 1024×640 and 1280×600 from 150 %. Each card keeps its name, timer and buttons in view and uncovered,
 * with the round's event line and without it. The choice comes from the e2e server (POST /e2e/choice, `e2e-main.ts`):
 * the scripted dice take seat 0 to the event cell with a choice card on top. The two cases the audit names first run on
 * every PR; the rest nightly (`@matrix`).
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { expectInView } from './inView.ts';
import { SETTLED } from './settled.ts';

const HOOK = 'http://127.0.0.1:3578/e2e/choice';
const CASES = [
  { card: 'choice', width: 1366, height: 650, scale: 200, gate: true },
  { card: 'choice', width: 1024, height: 640, scale: 150, gate: false },
  { card: 'choice', width: 1280, height: 600, scale: 150, gate: false },
  { card: 'auction', width: 1280, height: 600, scale: 150, gate: true },
  { card: 'auction', width: 1024, height: 640, scale: 150, gate: false },
  { card: 'auction', width: 1024, height: 640, scale: 200, gate: false },
  { card: 'auction', width: 1366, height: 650, scale: 200, gate: false },
] as const;

/** A room of this player and bots (its timers run, unlike the first game's), up to the player's first «Кинути». */
async function roomWithBots(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click(SETTLED);
  await expect(page.getByTestId('match')).toHaveAttribute('data-seat', '0', SETTLED);
  await expect(page.getByRole('button', { name: 'Кинути', exact: true }).first()).toBeVisible(
    SETTLED,
  );
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
}

for (const { card, width, height, scale, gate } of CASES) {
  test(`${width}×${height} at ${scale} %: the ${card} card keeps its name, timer and buttons in view${gate ? '' : ' @matrix'}`, async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({
      viewport: { width, height },
    });
    try {
      await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), String(scale));
      const page = await context.newPage();
      await roomWithBots(page);
      if (card === 'choice') {
        const matchId = await page.evaluate(() => {
          const raw =
            sessionStorage.getItem('rollisle.seat') ?? localStorage.getItem('rollisle.seat');
          return raw === null ? null : (JSON.parse(raw) as { matchId: string }).matchId;
        });
        expect(matchId, 'the match id').not.toBeNull();
        const res = await page.request.post(HOOK, { data: matchId ?? '' });
        expect(await res.text()).toBe('ok');
      }
      await page.getByRole('button', { name: 'Кинути', exact: true }).first().click(SETTLED);
      const testId = card === 'choice' ? 'choice-card' : 'auction';
      if (card === 'auction')
        await page.getByRole('button', { name: 'Не купувати' }).click(SETTLED);
      await expect(page.getByTestId(testId)).toBeVisible(SETTLED);
      // The choice's own time starts once the card has been read (D236); its ring comes then.
      await expect(page.getByTestId(testId).getByRole('timer')).toBeAttached(SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      if (card === 'auction') {
        // The lot's picture comes a moment later and narrows the name beside it (two lines, a taller ribbon).
        await expect
          .poll(
            () =>
              page
                .getByTestId('auction')
                .locator('.rib .rl2-thumb img')
                .evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)
                .catch(() => false),
            SETTLED,
          )
          .toBe(true);
      }
      // A toast waits while the pointer is on it, and the test's mouse stays where the last tap was.
      await page.mouse.move(0, 0);
      const buttons =
        card === 'choice'
          ? '[data-testid=choice-card] .choice-options button'
          : '[data-testid=auction] .auction-row button';
      await expectInView(page, `${width}×${height} at ${scale} %, ${card}`, [
        `[data-testid=${testId}] .rib h3`,
        `[data-testid=${testId}] [role=timer]`,
        buttons,
      ]);
    } finally {
      await context.close();
    }
  });
}
