/**
 * Spec §25 З1020: the challenge of the day from the list to its end, on this device alone. The save on the device brings
 * the end: with every rival out, whatever the day asks for is reached.
 */
import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations } from '../e2e/axe.ts';
import { openPlay } from '../e2e/hub.ts';

const START = { timeout: 30_000 };

async function openList(page: Page): Promise<void> {
  await openPlay(page);
  await page.getByTestId('challenges-open').click();
  await expect(page.getByTestId('challenge-day')).toBeVisible();
}

for (const theme of ['light', 'dark'] as const)
  test(`${theme}: start, reload, go on, pass, share`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.addInitScript((t) => {
      localStorage.setItem('rl.theme', t);
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: (data: { text: string }) => {
          (window as unknown as { shared: string }).shared = data.text;
          return Promise.resolve();
        },
      });
    }, theme);
    await page.setViewportSize({ width: 390, height: 844 });
    const asked: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/matchmake/')) asked.push(r.url());
    });
    await page.goto('/');
    await openList(page);
    await page.screenshot({ path: `test-results/daily-${theme}-list.png` });
    await expectNoAxeViolations(page, 'challenge of the day');
    await page.getByTestId('daily-start').click();

    const goal = page.getByTestId('challenge-goal');
    await expect(goal).toContainText('Раунд 1 з', START);
    await goal.click();
    await expect(page.getByTestId('challenge-about')).toContainText('Випробування дня,');
    await page.screenshot({ path: `test-results/daily-${theme}-goal.png` });

    // After a reload the list offers to go on with it, and the goal is there again.
    await page.reload();
    await openList(page);
    await expect(page.getByTestId('daily-start')).toHaveText('Продовжити');
    await page.evaluate(() => {
      const save = JSON.parse(localStorage.getItem('rl.deviceMatch') ?? '{}') as {
        state: { seats: { seat: number; status: string }[] };
      };
      for (const s of save.state.seats) if (s.seat !== 0) s.status = 'bankrupt';
      localStorage.setItem('rl.deviceMatch', JSON.stringify(save));
    });
    await page.getByTestId('daily-start').click();
    const end = page.getByTestId('challenge-end');
    await expect(end).toContainText('Випробування пройдено!', START);
    await expect(end).toContainText('Завтра буде нове випробування');
    await page.screenshot({ path: `test-results/daily-${theme}-end.png` });
    await expectNoAxeViolations(page, 'challenge of the day passed');
    await page.getByTestId('daily-share').click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { shared?: string }).shared))
      .toMatch(/^Rollisle, випробування дня, .+: пройдено, раунд 1 з \d+\. Спробуй і ти: http/);

    await page.getByTestId('challenge-list-open').click();
    await expect(page.getByTestId('daily-done')).toContainText('Пройдено, раунд 1 з');
    await page.screenshot({ path: `test-results/daily-${theme}-done.png` });
    expect(await page.evaluate(() => localStorage.getItem('rl.deviceMatch'))).toBeNull();
    expect(asked).toEqual([]);
  });
