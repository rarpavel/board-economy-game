/**
 * UI re-audit r8 M5 (spec §25 З399): the jail card keeps «Кинути на дубль» and «Сплатити» on the screen with larger
 * text, with the round's event line and without it. The audit found it under the fold from 150 % on 360×640 and at
 * 200 % on 360×780, 640×360 and 844×390. The scripted dice never send a player to quarantine: the e2e server puts seat
 * 0 there on request (POST /e2e/jail, `e2e-main.ts`).
 */
import { expect, test, type Page } from '@playwright/test';
import { expectInView } from './inView.ts';
import { SETTLED } from './settled.ts';

const HOOK = 'http://127.0.0.1:3578/e2e/jail';
const SCALES = [100, 130, 150, 200] as const;
const PHONES = [
  { width: 360, height: 640 },
  { width: 360, height: 780 },
  { width: 390, height: 844 },
  { width: 640, height: 360 },
  { width: 844, height: 390 },
] as const;

async function setScale(page: Page, percent: number): Promise<void> {
  await page.evaluate((v) => {
    localStorage.setItem('rl.textScale', String(v));
    // The setting listens to `storage` (another tab's change): the page applies the scale as the menu would.
    window.dispatchEvent(new StorageEvent('storage', { key: 'rl.textScale' }));
  }, percent);
  await expect(page.locator('html')).toHaveAttribute(
    'style',
    new RegExp(`--text-scale: ${percent / 100}\\b`),
  );
}

for (const viewport of PHONES) {
  test(`${viewport.width}×${viewport.height}: the jail card keeps its buttons in view at 100–200 %`, async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({
      viewport,
      isMobile: true,
      hasTouch: true,
      storageState: { cookies: [], origins: [] },
    });
    try {
      const page = await context.newPage();
      await page.goto('/');
      await page.getByRole('button', { name: 'Українська' }).click();
      await page.getByTestId('birth-month').selectOption('3');
      await page.getByTestId('birth-year').selectOption('2000');
      await page.getByRole('button', { name: 'Далі' }).click();
      await page.getByRole('button', { name: 'Далі' }).click();
      await page.getByRole('button', { name: 'Так, почати навчальну партію' }).click();
      await expect(page.getByRole('button', { name: 'Кинути', exact: true }).first()).toBeVisible({
        timeout: 60_000,
      });
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      const matchId = await page.evaluate(
        () =>
          sessionStorage.getItem('rl.firstGameMatch') ?? localStorage.getItem('rl.firstGameMatch'),
      );
      expect(matchId, 'the first game’s match id').not.toBeNull();
      const res = await page.request.post(HOOK, { data: matchId ?? '' });
      expect(await res.text()).toBe('ok');
      await expect(page.getByTestId('jail-card')).toBeVisible(SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      // The match's opening toasts (the role taken twice) go by themselves; they are not what is checked here. A
      // toast waits while the pointer is on it, and the test's mouse stays where the last tap was: move it away.
      await page.mouse.move(0, 0);
      await expect(page.locator('.rl-toastx')).toHaveCount(0, { timeout: 20_000 });
      for (const scale of SCALES) {
        await setScale(page, scale);
        await expectInView(page, `${viewport.width}×${viewport.height} at ${scale} %`, [
          '[data-testid=jail-card] .rib h3',
          '[data-testid=jail-card] .jail-actions button',
        ]);
      }
    } finally {
      await context.close();
    }
  });
}
