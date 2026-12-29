/**
 * Spec §25 З950: a challenge from the hub to its end. The server's hooks (e2e-main.ts) bring what the scripted dice
 * would not: a full group for «Остання клітинка», and rounds that ran out for the next one.
 */
import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations } from '../e2e/axe.ts';

const HOOKS = 'http://127.0.0.1:3578';
const START = { timeout: 30_000 };

async function hook(page: Page, name: string): Promise<void> {
  const id = await page.evaluate(
    () =>
      (JSON.parse(sessionStorage.getItem('rl.challengeMatch') ?? '{}') as { matchId?: string })
        .matchId,
  );
  const res = await fetch(`${HOOKS}/e2e/${name}`, { method: 'POST', body: id ?? '' });
  expect(await res.text()).toBe('ok');
}

for (const size of [
  { width: 360, height: 640 },
  { width: 1440, height: 900 },
]) {
  test(`${size.width}×${size.height}: pick, play, pass one, fail the next, leave`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(size);
    await page.goto('/');
    if (size.width < 768) await page.getByTestId('hub-play').click();
    await page.getByTestId('challenges-open').click();
    await expect(page.getByTestId('challenge-list').locator('li')).toHaveCount(6);
    await expectNoAxeViolations(page, 'challenges');
    await page.getByTestId('challenge-group').getByRole('button').click();

    const goal = page.getByTestId('challenge-goal');
    await expect(goal).toContainText('Група: 1 з 3', START);
    // The goal survives a reload of the page.
    await page.reload();
    await expect(goal).toContainText('Група: 1 з 3', START);
    await expect(page.getByRole('button', { name: 'Кинути' })).toBeVisible(START);
    await goal.click();
    await expect(page.getByTestId('challenge-about')).toContainText('за 8 раундів');
    await page.keyboard.press('Escape');

    await hook(page, 'build');
    const end = page.getByTestId('challenge-end');
    await expect(end).toContainText('Випробування пройдено!', START);
    await expectNoAxeViolations(page, 'challenge passed');
    await page.getByTestId('challenge-main').click();

    await expect(goal).toContainText('Рівні: 0 з 7', START);
    await hook(page, 'late');
    await expect(end).toContainText('Цього разу не вийшло', START);
    await expect(page.getByTestId('results')).toHaveCount(0);
    await page.getByTestId('challenge-list-open').click();
    await expect(page.getByTestId('challenge-done')).toHaveCount(1);

    // «Вийти» mid-way says what it does; «Здатися» would be the same thing twice.
    await page.getByTestId('challenge-duel').getByRole('button').click();
    await expect(goal).toContainText('Суперників у грі: 1', START);
    await page.getByTestId('menu-open').click();
    await expect(page.getByRole('button', { name: 'Здатися' })).toHaveCount(0);
    await page.getByTestId('match-menu').getByRole('button', { name: 'Вийти' }).click();
    await expect(page.getByTestId('match-confirm')).toContainText('можна будь-коли');
    await page.getByTestId('match-confirm-confirm').click();
    await expect(goal).toHaveCount(0);
  });
}
