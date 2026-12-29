/**
 * Spec §25 З740: the host picks the field by its picture in the waiting room and the guest sees it at once;
 * «Випадкове» gives both the same field; «Старт» stays on the phone's screen; a solo match plays the hub's choice.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const chosen = (page: Page) => page.evaluate(() => localStorage.getItem('rl.roomSkin'));

test('the host picks the field in the room, the guest sees the same one', async ({ browser }) => {
  const hostContext = await browser.newContext(PHONE);
  const guestContext = await browser.newContext(PHONE);
  try {
    const host = await hostContext.newPage();
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    await expect(host.getByTestId('room-field')).toHaveText('Поле: Україна');
    const code = ((await host.getByTestId('room-code').textContent()) ?? '').trim();
    const guest = await guestContext.newPage();
    await guest.goto(`/r/${code}`);
    await expect(guest.getByTestId('room-field')).toHaveText('Поле: Україна');
    await expect(guest.getByTestId('room-field-change')).toHaveCount(0);

    await host.getByTestId('room-field-change').click();
    await host.locator('[data-testid=field-picker] [data-field="skin.space"]').click();
    await expect(host.getByTestId('room-field')).toHaveText('Поле: Далека колонія');
    await expect(guest.getByTestId('room-field')).toHaveText('Поле: Далека колонія');
    await expect(host.getByTestId('field-picker')).toHaveCount(0);
    await expect(host.getByTestId('room-start')).toBeInViewport({ ratio: 1 });

    await host.getByTestId('room-field-change').click();
    await host.locator('[data-testid=field-picker] [data-field=random]').click();
    await expect(host.getByTestId('room-field')).not.toHaveText('Поле: Далека колонія');
    await expect(host.getByTestId('room-field-random')).toBeVisible();
    const drawn = (await host.getByTestId('room-field').textContent()) ?? '';
    await expect(guest.getByTestId('room-field')).toHaveText(drawn);

    // A reload keeps the drawn field; the start draws the next one for the host's next match.
    const before = await chosen(host);
    await host.reload();
    await expect(host.getByTestId('room-field')).toHaveText(drawn);
    expect(await chosen(host)).toBe(before);
    await host.getByTestId('room-start').click();
    await expect.poll(() => chosen(host)).not.toBe(before);
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});

test('the hub’s choice is the field of a match with bots', async ({ page }) => {
  await page.goto('/');
  await openPlay(page);
  await page.getByTestId('hub-field-change').click();
  await page.locator('[data-testid=field-picker] [data-field="skin.island"]').click();
  await expect(page.getByTestId('hub-field')).toHaveText('Поле: Острів Rollisle');
  // The manifest: the hub itself shows the pack's own pictures (З963), only the match reads the pack.
  const pack = page.waitForRequest((r) => /\/skins\/island\/[^/]+\/manifest\.json$/.test(r.url()));
  await page.getByRole('button', { name: 'Почати' }).click();
  await pack;
});
