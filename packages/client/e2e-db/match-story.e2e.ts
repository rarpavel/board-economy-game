/**
 * Spec §25 З640: «Як складалася партія» on the results, from a real match: the server counts it, the card comes by
 * itself, and «Реванш» stays free to press. A long match (the same answer, more rounds) fits every screen.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

async function finished(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click({ timeout: 20_000 });
  // A match in which no person made a turn does not count (З458), so roll once.
  const roll = page.getByRole('button', { name: 'Кинути', exact: true });
  await expect(roll).toBeEnabled({ timeout: 60_000 });
  await roll.click();
  // The surrender must come before the round ends by itself, about 6 s from here: no pause, and the clicks go straight to
  // the buttons, without Playwright's wait for two still frames, which takes seconds on a slow runner (nightly of 29.12).
  const menu = page.getByTestId('menu-open');
  if ((await menu.count()) > 0) {
    await menu.dispatchEvent('click');
    await page
      .getByTestId('match-menu')
      .getByRole('button', { name: 'Здатися', exact: true })
      .dispatchEvent('click');
    await page.getByTestId('match-confirm-confirm').dispatchEvent('click');
  } else {
    await page.getByRole('button', { name: 'Здатися', exact: true }).dispatchEvent('click');
    await page
      .locator('.consequence')
      .getByRole('button', { name: 'Здатися' })
      .dispatchEvent('click');
  }
}

/** Rounds of a long match, made here so every run draws the same lines. */
function longStory(seats: number, rounds: number): unknown {
  return {
    story: {
      seats: Array.from({ length: seats }, (_, seat) => {
        const out = seat === 2 ? 19 : null;
        return {
          seat,
          place: [2, 1, 4, 3][seat] ?? 4,
          exit: out === null ? 'finished' : 'bankrupt',
          outRound: out,
          capital: Array.from({ length: rounds + 1 }, (_, r) =>
            out !== null && r >= out
              ? 0
              : Math.round(
                  1500 +
                    ([70, 95, 5, 62][seat] ?? 0) * r +
                    260 * Math.sin(r / 2 + seat * 2) * (r / 12),
                ),
          ),
          rentGot: null,
          rentPaid: { round: 16, cell: 27, amount: 1240, other: 1 },
          group: seat === 1 ? { group: 'E', round: 12, rent: 3860 } : null,
        };
      }),
    },
  };
}

const sizes = [
  [390, 844, '100'],
  [360, 640, '200'],
  [844, 390, '100'],
  [768, 1024, '100'],
  [1280, 720, '100'],
] as const;

for (const [width, height, scale] of sizes) {
  test(`${width}×${height}, ${scale} %: the story comes by itself and hides nothing`, async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({
      viewport: { width, height },
      ...(baseURL === undefined ? {} : { baseURL }),
    });
    await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), scale);
    const page = await context.newPage();
    try {
      // The match here lasts one round; its real answer is checked, then a long match stands in for it.
      const answers: unknown[] = [];
      await page.route('**/api/profile/matches/*/story', async (r) => {
        const response = await r.fetch();
        const body = (await response.json()) as {
          story: { seats: { capital: number[] }[] } | null;
        };
        if (body.story === null) return r.fulfill({ response, json: body });
        answers.push(body.story.seats.map((s) => s.capital.length));
        return r.fulfill({ response, json: longStory(4, 28) });
      });
      await finished(page);
      await expect(page.getByTestId('results')).toBeVisible({ timeout: 100_000 });
      const story = page.getByTestId('results-story');
      await expect(story).toBeVisible({ timeout: 30_000 });
      await expect(story.getByTestId('story-line')).toHaveCount(4);
      expect(answers).toEqual([[2, 2]]);
      await expect(page.getByTestId('results-share')).toBeInViewport({ ratio: 0.99 });
      await expect(page.getByTestId('rematch')).toBeInViewport({ ratio: 0.99 });
      await page.screenshot({ path: test.info().outputPath('first.png') });
      await story.evaluate((el) => el.scrollIntoView({ block: 'start' }));
      const wide = await story.evaluate((el) =>
        [...el.querySelectorAll('*')]
          .filter((e) => {
            const edge = el.getBoundingClientRect();
            const b = e.getBoundingClientRect();
            return b.right > edge.right + 1 || b.left < edge.left - 1;
          })
          .map((e) => e.className.toString()),
      );
      expect(wide).toEqual([]);
      await page.screenshot({ path: test.info().outputPath('story.png') });
      // The arrows move along the rounds.
      const last = await story.getByTestId('story-at').textContent();
      await story.getByTestId('story-slider').focus();
      await page.keyboard.press('ArrowLeft');
      await expect(story.getByTestId('story-at')).not.toHaveText(last ?? '');
    } finally {
      await context.close();
    }
  });
}
