/**
 * Scenario audit r7 group 7 (spec §25 З412): a banner that only tells never lies over a card's title. Since З406 the
 * banner column stood over the card slot, so «Запас» менше хвилини» on a 360×640 phone covered «Збери …» of an own
 * debt (and the lot of an auction, the choice card's title, who offers a trade) at any text size. Now such a banner
 * lies under the card; one with a button («Бот грає за тебе · Я тут», C-1) stays over it and takes a tap.
 *
 * The scripted dice bring neither banner on cue, so the test puts them where the match renders them (`.match-banners`).
 * A banner that only tells lets taps through (pointer-events: none), which hit-testing would skip: the test gives it
 * pointer events back, so `blocked` sees what lies on top. The e2e server sets up the debt (POST /e2e/debt).
 */
import { expect, test, type Page } from '@playwright/test';
import { blocked } from './inView.ts';
import { SETTLED } from './settled.ts';

/** The e2e server's hook port: its game port (playwright.config.ts SCRIPTED_SERVER_PORT) + 1000. */
const HOOK = 'http://127.0.0.1:3578/e2e/debt';
const SCALES = [100, 150, 200] as const;
const PHONES = [
  { width: 360, height: 640 },
  { width: 640, height: 360 },
] as const;

/** «Запас» and the pause (only telling), with or without «Я тут» above them, as MatchScreen renders them. */
async function putBanners(page: Page, withBot: boolean): Promise<void> {
  await page.evaluate((bot) => {
    const column = document.querySelector('.match-banners');
    if (column === null) throw new Error('no banner column');
    column.replaceChildren();
    const tell = (id: string, text: string): HTMLElement => {
      const p = document.createElement('p');
      p.className = 'rl-banner hint banner e2e-tell';
      p.setAttribute('role', 'status');
      p.dataset['testid'] = id;
      p.textContent = text;
      p.style.pointerEvents = 'auto';
      return p;
    };
    if (bot) {
      const b = document.createElement('p');
      b.className = 'rl-banner hint banner bot-plays';
      b.setAttribute('role', 'status');
      const back = document.createElement('button');
      back.type = 'button';
      back.dataset['testid'] = 'im-back';
      back.textContent = 'Бот грає за тебе · Я тут';
      b.append(back);
      column.append(b);
    }
    column.append(
      tell('zapas-banner', '«Запас» скінчився: 24 с на хід'),
      tell('pause-waits', 'Чекаємо на Компас 0007 і Маяк 0003'),
    );
  }, withBot);
}

for (const viewport of PHONES) {
  test(`${viewport.width}×${viewport.height}: «Запас» lies under the debt card, «Я тут» over it`, async ({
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
      const roll = page.getByRole('button', { name: 'Кинути', exact: true }).first();
      await expect(roll).toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      const matchId = await page.evaluate(
        () =>
          sessionStorage.getItem('rl.firstGameMatch') ?? localStorage.getItem('rl.firstGameMatch'),
      );
      expect(matchId, 'the first game’s match id').not.toBeNull();
      const res = await page.request.post(HOOK, { data: matchId ?? '' });
      expect(await res.text()).toBe('ok');
      await roll.click();
      await expect(page.locator('.debt-card')).toBeVisible(SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      for (const withBot of [false, true]) {
        await putBanners(page, withBot);
        for (const scale of SCALES) {
          await page.evaluate((v) => {
            localStorage.setItem('rl.textScale', String(v));
            window.dispatchEvent(new StorageEvent('storage', { key: 'rl.textScale' }));
          }, scale);
          await expect(page.locator('html')).toHaveAttribute(
            'style',
            new RegExp(`--text-scale: ${scale / 100}\\b`),
          );
          const label = `${withBot ? '«Я тут» + ' : ''}«Запас» at ${scale} %`;
          // The title is not under a banner that only tells: either clear of the column or the card is on top.
          await expect
            .poll(
              async () => {
                const out = await blocked(page, ['.debt-card > .rib h3']);
                // «Я тут» may lie over the title (C-1: it must take a tap); a banner that only tells may not. On its
                // side the debt card scrolls its slot at large text (debt-in-view), so there only the banners count.
                const upright = viewport.height > viewport.width;
                return withBot || !upright ? out.filter((line) => line.includes('e2e-tell')) : out;
              },
              { message: `${label}: debt title` },
            )
            .toEqual([]);
          if (withBot)
            await expect
              .poll(() => blocked(page, ['[data-testid=im-back]']), {
                message: `${label}: «Я тут»`,
              })
              .toEqual([]);
        }
      }
    } finally {
      await context.close();
    }
  });
}
