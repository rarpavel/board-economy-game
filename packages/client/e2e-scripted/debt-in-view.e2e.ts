/**
 * Scenario audit r5 group 7 H-1 (spec §25 З372): an own debt keeps a way to cover it on the screen, whatever the
 * phone's height and the text size. Three rounds in a row a size threshold for the debt's bottom row (150 %, 759 px)
 * left a gap: at 130–140 % on a 360×780 or 390×844 phone with the round event under the players, neither the card's
 * «Заставити …» nor the bottom row was in view, and the game sold the holdings by itself after 56 s.
 *
 * The scripted dice never bring a debt: the e2e server sets one up on request (POST /e2e/debt, `e2e-main.ts`): seat 0
 * of a «Перша гра» rolls 4 + 5 onto a holding with three levels and owes 288 with 60 in cash and four holdings to
 * mortgage. The event line and the last round's plaque go into the HUD as in cards-tall-hud.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { SETTLED } from './settled.ts';

/** The e2e server's hook port: its game port (playwright.config.ts SCRIPTED_SERVER_PORT) + 1000. */
const HOOK = 'http://127.0.0.1:3578/e2e/debt';
const SCALES = [100, 120, 130, 140, 150, 200] as const;
const PHONES = [
  { width: 360, height: 780 },
  { width: 390, height: 844 },
  { width: 360, height: 640 },
] as const;

type Hud = 'event' | 'last round';

/** Puts the event line, or the last round's plaque in place of the clock, into the HUD as the match renders them. */
async function tallHud(page: Page, hud: readonly Hud[]): Promise<void> {
  await expect(page.getByTestId('clock')).toBeVisible(SETTLED);
  await page.evaluate((lines) => {
    const bar = document.querySelector('.match-hud');
    if (bar === null) throw new Error('no HUD');
    // A real event drawn meanwhile is that line already.
    if (lines.includes('event') && bar.querySelector('.hud-global') === null) {
      const p = document.createElement('p');
      p.className = 'global-banner hud-global';
      p.setAttribute('role', 'status');
      const title = document.createElement('strong');
      title.textContent = 'Ярмарок';
      p.append(title, ' · оренда +20 % на всі об’єкти · до кінця наступного раунду');
      bar.append(p);
    }
    if (lines.includes('last round')) {
      const clock = document.querySelector<HTMLElement>('[data-testid=clock]');
      if (clock === null) throw new Error('no clock');
      const p = document.createElement('p');
      p.className = 'rl-banner';
      p.textContent = 'Останній раунд · обміни закриті';
      clock.before(p);
      clock.style.display = 'none';
    }
  }, hud);
}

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

/**
 * What of `selectors` inside `card` is not wholly on the screen or lies under something else: each element's box
 * clipped by the viewport and every scrolling ancestor must keep all of its area, and its centre and four points near
 * its corners must reach it. Read in one go, since the bids change while the auction runs.
 */
async function hidden(card: Locator, selectors: string): Promise<string[]> {
  return card.evaluate((root, sel) => {
    const out: string[] = [];
    const scope = root.closest('.screen') ?? document;
    const els = [
      ...Array.from(root.querySelectorAll<HTMLElement>('.rib h3')).slice(0, 1),
      ...Array.from(scope.querySelectorAll<HTMLElement>(sel)).filter(
        (e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed',
      ),
    ];
    for (const e of els) {
      const r = e.getBoundingClientRect();
      let [l, t, rt, b] = [
        Math.max(r.left, 0),
        Math.max(r.top, 0),
        Math.min(r.right, innerWidth),
        Math.min(r.bottom, innerHeight),
      ];
      for (let a = e.parentElement; a !== null; a = a.parentElement) {
        if (
          getComputedStyle(a).overflowY === 'visible' &&
          getComputedStyle(a).overflowX === 'visible'
        )
          continue;
        const c = a.getBoundingClientRect();
        [l, t, rt, b] = [
          Math.max(l, c.left),
          Math.max(t, c.top),
          Math.min(rt, c.right),
          Math.min(b, c.bottom),
        ];
      }
      const name = `«${(e.textContent ?? '').trim().slice(0, 24)}»`;
      const area = r.width * r.height;
      const seen = Math.max(0, rt - l) * Math.max(0, b - t);
      if (area === 0 || seen < area - 1) {
        out.push(`${name} ${Math.round((100 * seen) / Math.max(area, 1))} % in view`);
        continue;
      }
      // Inside the rounded corners: hit testing follows the border radius.
      const d = Math.min(12, r.width / 4, r.height / 4);
      const points: [number, number][] = [
        [r.left + r.width / 2, r.top + r.height / 2],
        [r.left + d, r.top + d],
        [r.right - d, r.top + d],
        [r.left + d, r.bottom - d],
        [r.right - d, r.bottom - d],
      ];
      const over = points
        .map(([x, y]) => document.elementFromPoint(x, y))
        .filter((at) => at === null || !(e.contains(at) || at.contains(e)))
        .map((at) => (at === null ? 'nothing' : `${at.tagName.toLowerCase()}.${at.className}`));
      if (over.length > 0)
        out.push(`${name} covered at ${over.length} of 5 points by ${over.join(', ')}`);
    }
    return out;
  }, selectors);
}

/** The debt's «Заставити …» (the card's step or the bottom row's) wholly on the screen and on top, one of them. */
async function mortgageInView(page: Page): Promise<string[]> {
  const steps = page.locator('[data-testid=debt-step], [data-testid=debt-dock-step]');
  const seen: string[][] = [];
  for (let i = 0; i < (await steps.count()); i++) {
    const step = steps.nth(i);
    if (!(await step.isVisible())) continue;
    const id = `debt-step-${i}`;
    await step.evaluate((e, v) => e.setAttribute('data-e2e-step', v), id);
    const out = await hidden(page.locator('.screen.match'), `[data-e2e-step="${id}"]`);
    // hidden() also checks the card's title first: only the step's own lines count here.
    const own = out.filter((line) => line.includes('Заставити'));
    if (own.length === 0) return [];
    seen.push(own);
  }
  return seen.length === 0 ? ['no «Заставити …» on the screen'] : seen.flat();
}

for (const viewport of PHONES) {
  test(`own debt on a ${viewport.width}×${viewport.height} phone: «Заставити» in view at 100–200 %`, async ({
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
      const card = page.locator('.debt-card');
      await expect(card).toBeVisible(SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      for (const hud of [[], ['event'], ['last round']] as const) {
        if (hud.length > 0) await tallHud(page, hud);
        for (const scale of SCALES) {
          await setScale(page, scale);
          await expect
            .poll(() => mortgageInView(page), {
              message: `${hud.join(', ') || 'plain HUD'} at ${scale} %`,
            })
            .toEqual([]);
        }
      }
    } finally {
      await context.close();
    }
  });
}
