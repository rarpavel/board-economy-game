/**
 * Postponed Lows of a phone held sideways (spec §25 З414; backlog A06, A31, A32, A34 from scenario audits r6–r7
 * group 7):
 * - A06, A34: at 200 % the four players' chips stay on the screen and clear of the menu button, and «без зв'язку»
 *   leaves the cash in view (it lay over the avatar and the cash).
 * - A32: at 100 % «Завершити хід» beside its caption keeps whole words («Завершит/и хід»).
 * - A31: «Суперник вийшов: дограй проти бота…» keeps its title and «Грати далі» on the screen at 130–200 %.
 *
 * «без зв'язку» and «Можна ще будувати» do not come on cue on scripted dice: the test puts them where PlayerPanel and
 * ActionBar render them. The pill lets taps through, which hit-testing would skip: the test gives it pointer events
 * back, so `blocked` sees what lies on top.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { confirmExit } from '../e2e/matchMenu.ts';
import { blocked, expectInView } from './inView.ts';
import { SETTLED } from './settled.ts';

const SIDE = [
  { width: 640, height: 360 },
  { width: 844, height: 390 },
] as const;
/** The room's start on a loaded runner: the pick's 20 s and the match's first frames. */
const SLOW = { timeout: 45_000 };

async function setScale(page: Page, percent: number): Promise<void> {
  await page.evaluate((v) => {
    localStorage.setItem('rl.textScale', String(v));
    window.dispatchEvent(new StorageEvent('storage', { key: 'rl.textScale' }));
  }, percent);
  await expect(page.locator('html')).toHaveAttribute(
    'style',
    new RegExp(`--text-scale: ${percent / 100}\\b`),
  );
}

async function sidePage(
  browser: Browser,
  contexts: BrowserContext[],
  size: { width: number; height: number },
): Promise<Page> {
  const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true });
  contexts.push(context);
  return context.newPage();
}

/** A room with bots in the free seats, the role picked (or given by the room's timer), before the first roll. */
async function toRoll(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page
    .locator('.role-card')
    .first()
    .click({ timeout: 20_000 })
    .catch(() => undefined);
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible(SLOW);
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
}

for (const size of SIDE) {
  test(`${size.width}×${size.height}: the chips at 200 %, «без зв'язку» clear of the cash; «Завершити хід» whole at 100 %`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const contexts: BrowserContext[] = [];
    try {
      const page = await sidePage(browser, contexts, size);
      await toRoll(page);
      await expect(page.locator('.players li')).toHaveCount(4);

      // A32: «Завершити хід» and its caption, as ActionBar renders them, at the default text size.
      await setScale(page, 100);
      const words = await page.evaluate(() => {
        const bar = document.querySelector('.match-dock > .action-bar');
        if (bar === null) throw new Error('no action bar');
        // Hidden, not removed: React still owns them and may re-render the bar.
        for (const n of bar.querySelectorAll<HTMLElement>(':scope > :not(.timer)'))
          n.style.display = 'none';
        const end = document.createElement('button');
        end.type = 'button';
        end.dataset['e2eEnd'] = '';
        end.textContent = 'Завершити хід';
        const why = document.createElement('p');
        why.id = 'end-why';
        why.className = 'status end-why';
        why.textContent = 'Можна ще будувати';
        bar.append(end, why);
        const probe = document.createElement('span');
        probe.style.whiteSpace = 'nowrap';
        end.append(probe);
        const widths = ['Завершити', 'хід'].map((w) => {
          probe.textContent = w;
          return probe.getBoundingClientRect().width;
        });
        probe.remove();
        const cs = getComputedStyle(end);
        const inner =
          end.getBoundingClientRect().width -
          parseFloat(cs.paddingLeft) -
          parseFloat(cs.paddingRight) -
          parseFloat(cs.borderLeftWidth) -
          parseFloat(cs.borderRightWidth);
        return { inner, widest: Math.max(...widths) };
      });
      expect(words.inner, 'the button is as wide as its longest word').toBeGreaterThanOrEqual(
        words.widest - 1,
      );
      await expect(page.locator('[data-e2e-end]')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.action-bar > .end-why')).toBeInViewport({ ratio: 1 });
      await page.locator('[data-e2e-end], #end-why').evaluateAll((els) => {
        for (const el of els) el.remove();
      });

      // A06, A34: the last seat away, at 200 %.
      await page.evaluate(() => {
        const lis = document.querySelectorAll('.players li');
        const li = lis[lis.length - 1];
        if (li === undefined) throw new Error('no chips');
        li.setAttribute('data-away', '');
        const pill = document.createElement('span');
        pill.className = 'thinking away';
        pill.dataset['testid'] = 'away';
        pill.textContent = "без зв'язку";
        pill.style.pointerEvents = 'auto';
        const more = li.querySelector('.player-more');
        if (more === null) throw new Error('no player card in the chip');
        more.before(pill);
      });
      await setScale(page, 200);
      for (let i = 0; i < 4; i++)
        await expect(page.locator('.players li').nth(i), `chip ${i + 1}`).toBeInViewport({
          ratio: 1,
        });
      await expect
        .poll(() => blocked(page, ['.players li .cash']), { message: 'the cash at 200 %' })
        .toEqual([]);
      await expect(page.getByTestId('away')).toBeVisible();
      // No chip lies under the menu button (on 640×360 the fourth one's cash did).
      const overlaps = await page.evaluate(() => {
        const menu = document.querySelector('.match-menu-open')?.getBoundingClientRect();
        if (menu === undefined) throw new Error('no menu button');
        return Array.from(document.querySelectorAll('.players li'))
          .map((li, i) => ({ i, r: li.getBoundingClientRect() }))
          .filter(
            ({ r }) =>
              r.left < menu.right - 1 &&
              r.right > menu.left + 1 &&
              r.top < menu.bottom - 1 &&
              r.bottom > menu.top + 1,
          )
          .map(({ i }) => `chip ${i + 1}`);
      });
      expect(overlaps, 'chips under the menu button at 200 %').toEqual([]);
    } finally {
      for (const c of contexts) await c.close();
    }
  });
}

test('640×360: «Суперник вийшов» keeps its title and «Грати далі» on the screen at 130–200 %', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const contexts: BrowserContext[] = [];
  try {
    const size = SIDE[0];
    const host = await sidePage(browser, contexts, size);
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    const friend = await sidePage(browser, contexts, size);
    await friend.goto('/');
    await openPlay(friend);
    await friend.getByRole('textbox', { name: 'Код кімнати' }).fill(code);
    await friend.getByRole('button', { name: 'Зайти' }).click();
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.getByRole('button', { name: 'Старт' }).click();
    for (const p of [host, friend])
      await p
        .locator('.role-card')
        .first()
        .click({ timeout: 20_000 })
        .catch(() => undefined);
    await expect(friend.getByTestId('match')).toHaveAttribute('data-seat', '1', SLOW);
    await confirmExit(friend, 'Здатися');
    await expect(host.getByTestId('play-on')).toContainText('Суперник вийшов', SLOW);
    for (const scale of [130, 150, 200]) {
      await setScale(host, scale);
      await expectInView(host, `«Суперник вийшов» at ${scale} %`, [
        '[data-testid=play-on] > .rib h3',
        '[data-testid=play-on] .card-actions button',
      ]);
    }
  } finally {
    for (const c of contexts) await c.close();
  }
});
