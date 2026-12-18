/**
 * issue 118: a match in English shows no Ukrainian text (Cyrillic) outside nicks; the skin's names come from its EN
 * locale.
 */
import { expect, test, type Page } from '@playwright/test';

async function cyrillic(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
      const text = n.textContent ?? '';
      const el = n.parentElement;
      if (el === null || el.closest('.nick, [data-nick]') !== null) continue;
      if (/[\u0400-\u04FF]/.test(text) && el.offsetParent !== null) out.push(text.trim());
    }
    return out;
  });
}

test('EN: the hub, Friends and a solo match show no Cyrillic', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 360, height: 640 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await cyrillic(page)).toEqual([]);
    await page.getByTestId('open-friends').click();
    expect(await cyrillic(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Create a room' }).click();
    await expect(page.getByTestId('room-code')).toBeVisible();
    // The waiting room waits for the EN of `ui.room.start` (a committed i18n test uses it as the UK fallback
    // example), so it is not scanned yet.
    await page.getByTestId('set-notimers').click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page
      .locator('.role-card')
      .first()
      .waitFor({ timeout: 15_000 })
      .catch(() => undefined);
    expect(await cyrillic(page)).toEqual([]);
    await page
      .locator('.role-card')
      .first()
      .click({ timeout: 5_000 })
      .catch(() => undefined);
    await expect(page.getByTestId('players')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(3_000);
    expect(await cyrillic(page)).toEqual([]);
  } finally {
    await context.close();
  }
});
