/**
 * Spec §25 З990: «Повідомити про проблему» at the foot of the results. The letter opens under it and nothing (the
 * actions that stick to the sheet's foot included) covers it, on a small phone upright and sideways and on a desktop.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';
import { confirmExit } from './matchMenu.ts';

const SIZES = [
  { name: 'phone', width: 360, height: 640 },
  { name: 'sideways', width: 740, height: 360 },
  { name: 'desktop', width: 1280, height: 800 },
] as const;

test('the letter on the results names the match and is not covered', async ({ browser }) => {
  test.setTimeout(120_000);
  const contexts = await Promise.all(
    [0, 1].map(() =>
      browser.newContext({ viewport: { width: 360, height: 640 }, locale: 'uk-UA' }),
    ),
  );
  try {
    const [host, guest] = await Promise.all(contexts.map((c) => c.newPage()));
    if (host === undefined || guest === undefined) throw new Error('two pages');
    // The test's browser has no mail app to open.
    await host.addInitScript(() => {
      document.addEventListener('click', (e) => {
        if ((e.target as Element).closest('a[href^="mailto:"]') !== null) e.preventDefault();
      });
    });
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Місця −' }).click();
    await host.getByRole('button', { name: 'Місця −' }).click();
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    await expect(host.getByTestId('room-code')).toHaveText(/\S/);
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.goto(`/?room=${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.getByRole('button', { name: 'Старт' }).click();
    for (const page of [host, guest])
      await page.locator('.role-card').first().click({ timeout: 20_000 });
    await expect(guest.getByTestId('match')).toBeAttached({ timeout: 20_000 });
    await confirmExit(guest, 'Здатися');
    const results = host.getByTestId('results');
    await expect(results).toBeVisible({ timeout: 20_000 });

    const row = results.getByTestId('report-problem');
    const body = new URL((await row.getAttribute('href')) ?? '').searchParams.get('body') ?? '';
    expect(body).toMatch(/Партія: [0-9a-f-]{36}/);
    expect(body).not.toContain(code);
    await row.click();
    for (const { name, width, height } of SIZES) {
      await host.setViewportSize({ width, height });
      const copy = results.getByTestId('report-copy-text');
      await copy.scrollIntoViewIfNeeded();
      await expect(copy).toBeInViewport({ ratio: 1 });
      // A trial click fails when something lies over the button.
      await copy.click({ trial: true });
      const letter = await results.getByTestId('report-copy').boundingBox();
      expect(letter?.x, `${name}: inside the screen`).toBeGreaterThanOrEqual(0);
      expect((letter?.x ?? 0) + (letter?.width ?? width)).toBeLessThanOrEqual(width);
      await host.screenshot({ path: test.info().outputPath(`${name}.png`) });
    }
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});
