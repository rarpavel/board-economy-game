/**
 * #128 decision 4: the release smoke, run on chromium, firefox, webkit and the emulated Pixel 7 and iPhone 13
 * (playwright.config.ts projects, `--grep @release`). A new device goes through onboarding, plays its first turn
 * against bots and leaves, then opens a room that a second browser joins by code; both reach the board.
 * A full match to the end is a device row of docs/release/checklist.md (a 40-min game does not fit a nightly run;
 * docs/specs/128-release-checklist.md, implementation notes).
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';
import { confirmExit } from './matchMenu.ts';

const seqOf = async (page: Page): Promise<number> =>
  Number(await page.getByTestId('match').getAttribute('data-seq'));

async function leaveMatch(page: Page): Promise<void> {
  await confirmExit(page, 'Вийти');
  await expect(page.getByRole('heading', { name: 'Як граємо?' })).toBeVisible();
}

test('@release new device: onboarding, a turn against bots, then a room by code with a second browser', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  const fresh = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    locale: 'uk-UA',
  });
  const page = await fresh.newPage();
  let friendContext: BrowserContext | null = null;
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    // Onboarding (#94).
    await page.goto('/');
    await page.getByRole('button', { name: 'Українська' }).click();
    await page.getByTestId('birth-month').selectOption('3');
    await page.getByTestId('birth-year').selectOption('2000');
    await page.getByRole('button', { name: 'Далі' }).click();
    await expect(page.getByRole('heading', { name: 'Як тебе звати в грі?' })).toBeVisible();
    await page.getByRole('button', { name: 'Далі' }).click();
    // Menus clarity audit r1 H3: on a phone under 700 px (iPhone 13) «Як граємо?» waits while the first-run question is up.
    await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeVisible();
    await expect(page.getByTestId('old-browser')).toHaveCount(0);

    // Against bots: role, then this seat's turn moves the journal.
    await openPlay(page);
    await page.getByTestId('solo-notimers').check();
    await page.getByRole('button', { name: 'Почати з ботами' }).click();
    await page.locator('.role-card').first().click({ timeout: 20_000 });
    await expect(page.getByTestId('board-slot').locator('canvas')).toHaveCount(1);
    const roll = page.getByRole('button', { name: 'Кинути', exact: true });
    await expect(roll).toBeVisible({ timeout: 90_000 });
    const before = await seqOf(page);
    await roll.click();
    await expect.poll(() => seqOf(page)).toBeGreaterThan(before);
    await leaveMatch(page);

    // A room by code with a second browser.
    await openPlay(page);
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await page.getByTestId('room-code').textContent())?.trim() ?? '';
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    friendContext = await browser.newContext({ locale: 'uk-UA' });
    const friend = await friendContext.newPage();
    friend.on('pageerror', (e) => errors.push(e.message));
    await friend.goto('/');
    await openPlay(friend);
    await friend.getByRole('textbox', { name: 'Код кімнати' }).fill(code);
    await friend.getByRole('button', { name: 'Зайти' }).click();
    await expect(friend.getByTestId('room-code')).toHaveText(code);
    await page.getByRole('button', { name: 'Старт' }).click();
    // Both pick before the slow board checks: the room deals the roles itself 20 s after the start, and on a busy
    // runner that took the friend's cards mid-click. A pick lost to that timer is fine, the match below is what counts.
    await Promise.all(
      [page, friend].map((p) =>
        expect(p.locator('.role-card').first()).toBeVisible({ timeout: 20_000 }),
      ),
    );
    for (const p of [page, friend]) {
      await p
        .locator('.role-card')
        .first()
        .click({ timeout: 20_000 })
        .catch(async (e: unknown) => {
          if ((await p.locator('.role-card').count()) > 0) throw e;
        });
    }
    for (const p of [page, friend]) {
      await expect(p.getByTestId('board-slot').locator('canvas')).toHaveCount(1);
      await expect(p.getByTestId('player')).toHaveCount(4);
    }
    await leaveMatch(friend);
    await leaveMatch(page);
    expect(errors).toEqual([]);
  } finally {
    await friendContext?.close();
    await fresh.close();
  }
});
