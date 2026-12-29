/**
 * Spec §25 З900, З901: «Складний» chosen in Settings reaches the match, and the card of every bot says how it plays,
 * whole and on the screen, on a phone and on a computer.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

/** The game server of playwright.config.ts. */
const SERVER = 'http://127.0.0.1:2577';

for (const viewport of [
  { width: 360, height: 640 },
  { width: 1280, height: 800 },
]) {
  test(`hard bots show their characters at ${viewport.width} px`, async ({ browser }, info) => {
    test.setTimeout(90_000);
    const phone = viewport.width < 600;
    const context = await browser.newContext({ viewport, hasTouch: phone, isMobile: phone });
    try {
      const page = await context.newPage();
      // The setting needs an account; a guest gets one with the first match, so this one is made up front.
      const guest = await page.request.post(`${SERVER}/api/auth/sign-in/anonymous`);
      const { token } = (await guest.json()) as { token: string };
      await context.addInitScript((t) => localStorage.setItem('rollisle.session', t), token);
      await page.goto('/');
      await page.getByTestId('open-settings').click();
      const level = page.getByTestId('bot-level-setting');
      await level.getByRole('combobox').click();
      await level.getByRole('option', { name: 'Складний' }).click();
      await expect(level.getByRole('combobox')).toContainText('Складний');
      await page.goto('/');
      await openPlay(page);
      await page.getByTestId('solo-notimers').check();
      await page.getByRole('button', { name: 'Почати з ботами' }).click();
      await page.locator('.role-card').first().click({ timeout: 20_000 });
      const bots = page.getByTestId('players').locator('li[data-control="bot"]');
      await expect(bots).toHaveCount(3, { timeout: 20_000 });
      const seen = new Set<string>();
      for (let i = 0; i < 3; i++) {
        const chip = bots.nth(i);
        await chip.locator('.avatar-menu').click();
        const style = chip.getByTestId('bot-style');
        await expect(style).toBeVisible();
        seen.add((await style.textContent()) ?? '');
        const box = await style.boundingBox();
        if (box === null) throw new Error('no box');
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        if (i === 0) await page.screenshot({ path: info.outputPath('card.png') });
        await page.keyboard.press('Escape');
      }
      expect(seen.size).toBe(3);
    } finally {
      await context.close();
    }
  });
}
