/**
 * Spec §25 З750: «Останні партії» opens a match over the profile, with the names of its own field, and fits every
 * screen; Esc closes the sheet and leaves the player in the profile. The list and the match are made here: a real
 * match long enough for the list takes most of an hour (who gets which name: server past-match.db.test.ts).
 */
import { expect, test } from '@playwright/test';

const ROUNDS = 28;
const match = {
  skin: 'skin.island',
  seats: [
    { seat: 1, place: 1, who: 'player', nick: 'Мандрівний Їжак' },
    { seat: 0, place: 2, who: 'you', nick: null },
    { seat: 3, place: 3, who: 'player', nick: null },
    { seat: 2, place: 4, who: 'bot', nick: null },
  ],
  story: {
    seats: [0, 1, 2, 3].map((seat) => ({
      seat,
      place: [2, 1, 4, 3][seat],
      exit: 'finished',
      outRound: null,
      capital: Array.from({ length: ROUNDS + 1 }, (_, r) =>
        Math.round(1500 + ([70, 110, 5, 55][seat] ?? 0) * r + 20 * r * Math.sin(r / 2 + seat * 2)),
      ),
      rentGot: null,
      rentPaid: { round: 16, cell: 27, amount: 1240, other: 1 },
      group: seat === 1 ? { group: 'E', round: 12, rent: 3860 } : null,
    })),
  },
};
const row = { place: 2, xp: 180, people: 3, finishedAt: '2026-12-20T18:00:00.000Z' };

const sizes = [
  [390, 844, '100'],
  [360, 640, '200'],
  [844, 390, '100'],
  [1280, 720, '100'],
] as const;

for (const [width, height, scale] of sizes) {
  test(`${width}×${height}, ${scale} %: a past match opens from the profile`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width, height } });
    await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), scale);
    const page = await context.newPage();
    try {
      await page.route('**/api/profile/matches', (r) =>
        r.fulfill({
          json: {
            matches: [
              { matchId: 'new', ...row },
              { matchId: 'old', ...row },
            ],
          },
        }),
      );
      await page.route('**/api/profile/matches/*', (r) =>
        r.fulfill({
          json: { match: r.request().url().endsWith('/old') ? { ...match, story: null } : match },
        }),
      );
      await page.goto('/');
      await page.getByRole('button', { name: 'Профіль', exact: true }).first().click();
      const rows = page.getByTestId('history-row').getByRole('button');
      await expect(rows).toHaveCount(2);
      await rows.first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath('list.png') });
      await rows.first().click();
      const sheet = page.getByTestId('past-match');
      await expect(sheet.getByTestId('past-seats').locator('li')).toHaveCount(4);
      await expect(sheet.getByTestId('story-line')).toHaveCount(4);
      // The moment names the cell as the match's own field does, not by its number.
      await expect(sheet.getByTestId('story-moments')).toContainText(/рента: \D+, 1\s240/);
      await sheet.evaluate((el) =>
        Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)),
      );
      await page.screenshot({ path: test.info().outputPath('match.png') });
      const wide = await sheet.evaluate((el) => {
        const edge = el.getBoundingClientRect();
        return [...el.querySelectorAll('*')]
          .filter((e) => {
            const b = e.getBoundingClientRect();
            return b.right > edge.right + 1 || b.left < edge.left - 1;
          })
          .map((e) => e.className.toString());
      });
      expect(wide).toEqual([]);
      await sheet.getByTestId('results-story').evaluate((el) => el.scrollIntoView());
      await page.screenshot({ path: test.info().outputPath('story.png') });

      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await expect(page.getByTestId('profile')).toBeVisible();
      await expect(rows.first()).toBeFocused();

      await rows.last().click();
      await expect(sheet.getByTestId('past-seats').locator('li')).toHaveCount(4);
      await expect(sheet.getByTestId('results-story')).toHaveCount(0);
      await page.screenshot({ path: test.info().outputPath('old.png') });
    } finally {
      await context.close();
    }
  });
}
