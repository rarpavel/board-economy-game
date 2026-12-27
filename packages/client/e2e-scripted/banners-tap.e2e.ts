/**
 * Scenario audit r6 group 7 C-1 (spec §25 З406): no banner of the match lies over a button to act. On a phone
 * «Запас» скінчився» stood at the same spot as «Бот грає за тебе · Я тут», later and on top, so the seat could not be
 * taken back from the bot (0 of 81 points reached the button). The banners now stand in one column.
 *
 * The scripted dice bring neither state on cue (a bot takes the seat after two silent turns), so the test puts the
 * banners where the match renders them: «Я тут» and «Запас» in the board's banner column (`.match-banners`), the
 * solo «Продовжити?» before the match screen as App renders it. It taps none of them: each button, and the turn's
 * main button («Кинути»), must take a finger at all nine points of a 3×3 grid inside it.
 */
import { expect, test, type Page } from '@playwright/test';
import { SETTLED } from './settled.ts';

const SCREENS = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 640, height: 360 },
] as const;
const SCALES = [100, 150, 200] as const;

/** The match's banners, as MatchScreen and App render them, without the handlers. */
async function putBanners(page: Page, room: 'friends' | 'solo'): Promise<void> {
  await page.evaluate((kind) => {
    const column = document.querySelector('.match-banners');
    if (column === null) throw new Error('no banner column');
    column.replaceChildren();
    const bot = document.createElement('p');
    bot.className = 'rl-banner hint banner bot-plays';
    bot.setAttribute('role', 'status');
    const back = document.createElement('button');
    back.type = 'button';
    back.dataset['testid'] = 'im-back';
    back.textContent = 'Бот грає за тебе · Я тут';
    bot.append(back);
    const zapas = document.createElement('p');
    zapas.className = 'rl-banner hint banner';
    zapas.setAttribute('role', 'status');
    zapas.dataset['testid'] = 'zapas-banner';
    zapas.textContent = '«Запас» скінчився: 24 с на хід';
    document.querySelector('[data-e2e-still]')?.remove();
    // A bot takes a seat only at a table with friends; «Продовжити?» asks only in a solo match.
    if (kind === 'friends') {
      column.append(bot, zapas);
      return;
    }
    column.append(zapas);
    const screen = document.querySelector('.screen.match');
    if (screen === null) throw new Error('no match screen');
    const still = document.createElement('div');
    still.dataset['e2eStill'] = '';
    still.setAttribute('role', 'alertdialog');
    still.className = 'rl-banner hint banner still-there';
    const go = document.createElement('button');
    go.type = 'button';
    go.dataset['testid'] = 'still-there';
    go.textContent = 'Продовжити?';
    const why = document.createElement('span');
    why.className = 'meta';
    why.textContent = 'Ходу давно немає. Без відповіді партія скоро стане на паузу';
    still.append(go, why);
    screen.before(still);
  }, room);
}

/** Of a 3×3 grid inside each element (12 % in from its edges), the points whose hit is not that element. */
async function missed(page: Page, selectors: readonly string[]): Promise<string[]> {
  return page.evaluate((sels) => {
    const out: string[] = [];
    for (const sel of sels) {
      const e = document.querySelector<HTMLElement>(sel);
      if (e === null) {
        out.push(`${sel}: none`);
        continue;
      }
      const r = e.getBoundingClientRect();
      let hit = 0;
      const over = new Set<string>();
      for (const fx of [0.12, 0.5, 0.88])
        for (const fy of [0.12, 0.5, 0.88]) {
          const at = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
          if (at !== null && (at === e || e.contains(at))) hit++;
          else over.add(at === null ? 'nothing' : `${at.tagName.toLowerCase()}.${at.className}`);
        }
      if (hit < 9) out.push(`${sel}: ${hit}/9, over it ${[...over].join(', ')}`);
    }
    return out;
  }, selectors);
}

for (const viewport of SCREENS) {
  test(`${viewport.width}×${viewport.height}: «Я тут», «Продовжити?» and «Кинути» take a tap under the banners`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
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
      await roll.evaluate((e) => e.setAttribute('data-e2e-roll', ''));
      for (const [room, button] of [
        ['friends', '[data-testid=im-back]'],
        ['solo', '[data-testid=still-there]'],
      ] as const)
        for (const scale of SCALES) {
          await putBanners(page, room);
          await page.evaluate((v) => {
            localStorage.setItem('rl.textScale', String(v));
            window.dispatchEvent(new StorageEvent('storage', { key: 'rl.textScale' }));
          }, scale);
          await expect(page.locator('html')).toHaveAttribute(
            'style',
            new RegExp(`--text-scale: ${scale / 100}\\b`),
          );
          await expect
            .poll(() => missed(page, [button, '[data-e2e-roll]']), {
              message: `${room}: ${viewport.width}×${viewport.height} at ${scale} %`,
            })
            .toEqual([]);
        }
    } finally {
      await context.close();
    }
  });
}
