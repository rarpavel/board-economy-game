/**
 * З590: «Поділитися» on the results. The picture is a real PNG drawn by the browser; the button never lies over the
 * moment's words or takes «Реванш» off the first screen, also at 200 % text; the Android app's WebView, which drops
 * downloads, shows the picture instead.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

async function results(
  browser: Browser,
  viewport: { width: number; height: number },
  options: { scale?: number; userAgent?: string; menu?: boolean } = {},
): Promise<Page> {
  const context = await browser.newContext({
    viewport,
    ...(options.userAgent === undefined ? {} : { userAgent: options.userAgent }),
  });
  await context.addInitScript(
    ([scale, menu]) => {
      localStorage.setItem('rl.textScale', String(scale));
      const shared: unknown[] = [];
      Object.assign(window, { shared });
      const define = (name: string, value: unknown): void => {
        Object.defineProperty(navigator, name, { value, configurable: true });
      };
      // Headless Chromium has no share menu: the test's own, or none.
      define('canShare', menu ? () => true : undefined);
      define(
        'share',
        menu
          ? async (d: ShareData) => {
              const file = d.files?.[0];
              shared.push([d.text, file?.name, file?.type, (file?.size ?? 0) > 50_000]);
            }
          : undefined,
      );
    },
    [options.scale ?? 100, options.menu ?? false] as const,
  );
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
    timeout: 20_000,
  });
  const menu = page.getByTestId('menu-open');
  if ((await menu.count()) > 0) {
    await menu.click();
    await page
      .getByTestId('match-menu')
      .getByRole('button', { name: 'Здатися', exact: true })
      .click();
    await page.getByTestId('match-confirm-confirm').click();
  } else {
    await page.getByRole('button', { name: 'Здатися', exact: true }).click();
    await page.locator('.consequence').getByRole('button', { name: 'Здатися' }).click();
  }
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 20_000 });
  // The win sequence ends within 3.5 s; everything is then where it stays.
  await page.waitForTimeout(3_600);
  return page;
}

for (const [width, height, scale] of [
  [360, 640, 100],
  [360, 640, 200],
  [390, 844, 100],
  [390, 844, 200],
  [844, 390, 100],
  [844, 390, 200],
  [1280, 720, 100],
] as const) {
  test(`${width}×${height}, ${scale} %: «Поділитися» and «Реванш» are both free to press`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const page = await results(browser, { width, height }, { scale });
    try {
      const share = page.getByTestId('results-share');
      await page.screenshot({ path: test.info().outputPath('results.png') });
      for (const button of [share, page.getByTestId('rematch')]) {
        await expect(button).toBeInViewport({ ratio: 0.99 });
        // Not `blocked`: on a desktop the layer is fixed inside a clipping panel, which that reading counts as a cut.
        const reached = await button.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [0.15, 0.5, 0.85].every((k) => {
            const at = document.elementFromPoint(r.left + r.width * k, r.top + r.height / 2);
            return at !== null && el.contains(at);
          });
        });
        expect(reached).toBe(true);
      }
      const box = await share.boundingBox();
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
      const over = await share.evaluate((el) => {
        const a = el.getBoundingClientRect();
        return ['.results-kicker', '.results-heading', '.results-gap', '.results-podium']
          .filter((s) => {
            const node = document.querySelector(s);
            if (node === null) return false;
            // A full-width block counts by its words, the kicker's pill by its box.
            const range = document.createRange();
            range.selectNodeContents(node);
            const boxes =
              s === '.results-kicker'
                ? [node.getBoundingClientRect()]
                : [...range.getClientRects()];
            return boxes.some(
              (b) => b.left < a.right && a.left < b.right && b.top < a.bottom && a.top < b.bottom,
            );
          })
          .join(' ');
      });
      expect(over).toBe('');
    } finally {
      await page.context().close();
    }
  });
}

test('without a share menu the picture is downloaded, 1080×1350', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await results(browser, { width: 1280, height: 720 });
  try {
    const waiting = page.waitForEvent('download');
    await page.getByTestId('results-share').click();
    const download = await waiting;
    expect(download.suggestedFilename()).toBe('rollisle.png');
    const path = test.info().outputPath('rollisle.png');
    await download.saveAs(path);
    const png = readFileSync(path);
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);
    await expect(page.getByTestId('toast').first()).toContainText('Картинку завантажено');
  } finally {
    await page.context().close();
  }
});

test('a phone hands the picture and the link to its share menu in one tap', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await results(browser, { width: 390, height: 844 }, { menu: true });
  try {
    await page.getByTestId('results-share').click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared))
      .toEqual([
        [
          `Моя партія в Rollisle: 2-ге місце. Спробуй і ти: ${new URL(page.url()).origin}`,
          'rollisle.png',
          'image/png',
          true,
        ],
      ]);
  } finally {
    await page.context().close();
  }
});

test('the Android app shows the picture on the screen', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await results(
    browser,
    { width: 360, height: 640 },
    {
      userAgent:
        'Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 Version/4.0 Chrome/146.0.0.0 Mobile Safari/537.36 RollisleApp/1.1',
    },
  );
  try {
    await page.getByTestId('results-share').click();
    const picture = page.getByTestId('results-share-picture');
    await expect(picture).toBeInViewport({ ratio: 0.99 });
    await expect(page.getByTestId('results-share-link')).toBeInViewport({ ratio: 0.99 });
    await page.screenshot({ path: test.info().outputPath('shown.png') });
  } finally {
    await page.context().close();
  }
});
