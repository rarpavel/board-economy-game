/**
 * #91: sound settings in the match: «−» / «+» change the volume by 10 with the value announced, the choice survives a
 * reload, and playing a turn with sound on raises no page error (Web Audio starts on the first gesture).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';
import { openMenu } from './matchMenu.ts';

test('effects volume from the match menu, kept after reload', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();

    // M2/M4b: sound lives in the match menu «☰» on every layout.
    await openMenu(page);
    const effects = page.getByTestId('match-menu').getByRole('group', { name: 'Ефекти' });
    await expect(effects.locator('output')).toHaveText('80%');
    await effects.getByRole('button', { name: 'Ефекти: тихіше' }).click();
    await expect(effects.locator('output')).toHaveText('70%');
    const box = await effects.getByRole('button', { name: 'Ефекти: гучніше' }).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Кинути', exact: true }).click({ timeout: 60_000 });
    await page.waitForTimeout(1500);
    expect(errors).toEqual([]);

    await page.reload();
    await page.waitForFunction(() => localStorage.getItem('rl.audio') !== null);
    expect(
      JSON.parse((await page.evaluate(() => localStorage.getItem('rl.audio'))) ?? '{}'),
    ).toMatchObject({
      effects: 70,
    });
  } finally {
    await context.close();
  }
});
