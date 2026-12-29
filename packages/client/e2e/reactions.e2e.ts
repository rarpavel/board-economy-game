/**
 * Issue 101: a quick phrase goes as an id and shows in the receiver's language as a bubble at the sender's avatar;
 * the button rests 2 s; a muted seat's reactions stay hidden, through a reload of the same match.
 */
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function player(
  browser: Browser,
  locale: string,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ locale });
  return { page: await context.newPage(), close: () => context.close() };
}

async function pickRole(page: Page): Promise<void> {
  await page
    .locator('.role-card')
    .first()
    .click({ timeout: 15_000 })
    .catch(() => undefined);
}

/**
 * Whether the button got disabled from now on, seen by the page itself: it rests for 2 s only, and on a slow runner that
 * passed between two questions from the test (issue 341).
 */
async function watchRest(button: Locator): Promise<() => Promise<boolean>> {
  await button.evaluate((el: HTMLButtonElement) => {
    delete el.dataset['rested'];
    const seen = new MutationObserver(() => {
      if (!el.disabled) return;
      el.dataset['rested'] = 'yes';
      seen.disconnect();
    });
    seen.observe(el, { attributes: true, attributeFilter: ['disabled'] });
  });
  return async () => (await button.getAttribute('data-rested')) === 'yes';
}

test('a phrase reaches the other player in their language; mute hides it', async ({ browser }) => {
  test.setTimeout(120_000);
  const host = await player(browser, 'uk-UA');
  const guest = await player(browser, 'en-US');
  try {
    await host.page.goto('/');
    await openPlay(host.page);
    await host.page.getByRole('button', { name: 'Місця −' }).click();
    await host.page.getByRole('button', { name: 'Місця −' }).click();
    await host.page.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.page.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.page.goto(`/?room=${code}`);
    await expect(host.page.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.page.getByRole('button', { name: 'Старт' }).click();
    await Promise.all([pickRole(host.page), pickRole(guest.page)]);
    await expect(host.page.getByTestId('reactions')).toBeVisible({ timeout: 20_000 });
    await expect(guest.page.getByTestId('reactions')).toBeVisible({ timeout: 20_000 });
    const hostSeat = await host.page.getByTestId('match').getAttribute('data-seat');

    const open = host.page.getByTestId('reactions').getByRole('button', { name: 'Реакції' });
    await open.click();
    const hostRow = guest.page.locator(`[data-testid=player][data-seat="${hostSeat}"]`);
    const rested = await watchRest(open);
    // The bubble stays for 2.5 s: the guest's page is watched from before the press.
    await Promise.all([
      expect(hostRow.getByTestId('reaction-bubble')).toHaveText('Good game!', { timeout: 20_000 }),
      host.page.getByRole('button', { name: 'Гарна гра!' }).click(),
    ]);
    await expect.poll(rested).toBe(true);
    await expect(guest.page.getByTestId('reaction-live')).toContainText('Good game!');
    await expect(open).toBeEnabled({ timeout: 5_000 });

    // Mute the host from the avatar menu; it holds through a reload.
    await hostRow.locator('.avatar-menu').click();
    await guest.page.getByRole('button', { name: 'Mute reactions' }).click();
    await expect(hostRow.getByRole('img', { name: 'Reactions muted' })).toBeVisible();
    await guest.page.reload();
    await expect(
      guest.page
        .locator(`[data-testid=player][data-seat="${hostSeat}"]`)
        .getByRole('img', { name: 'Reactions muted' }),
    ).toBeVisible({ timeout: 20_000 });
    await open.click();
    const restedAgain = await watchRest(open);
    await host.page.getByRole('button', { name: 'Свято' }).click();
    await expect.poll(restedAgain).toBe(true);
    await expect(open).toBeEnabled({ timeout: 5_000 });
    await expect(
      guest.page
        .locator(`[data-testid=player][data-seat="${hostSeat}"]`)
        .getByTestId('reaction-bubble'),
    ).toHaveCount(0);
  } finally {
    await host.close();
    await guest.close();
  }
});
