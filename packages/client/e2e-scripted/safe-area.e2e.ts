/**
 * Issue 104 decision 3: with viewport-fit=cover the page runs under the notch and the home indicator. With a
 * simulated inset (Chromium's safe-area override) no control sits inside it: on the hub, the role pick and the
 * match, in portrait and in landscape.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

async function setInsets(page: Page, insets: Insets): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
}

/** Controls that overlap an inset band: the top band at the top of the page, the bottom band at its end. */
async function controlsInInsets(page: Page, insets: Insets): Promise<string[]> {
  const scan = (edge: 'top' | 'bottom'): Promise<string[]> =>
    page.evaluate(
      ({ insets, edge }) => {
        const w = innerWidth;
        const h = innerHeight;
        const out: string[] = [];
        const controls = document.querySelectorAll<HTMLElement>(
          'button, a[href], input, select, textarea, [role="tab"], [tabindex="0"]',
        );
        for (const el of controls) {
          if (!el.checkVisibility()) continue;
          // The visible part: a scrolling panel clips what is scrolled out of it.
          const box = el.getBoundingClientRect();
          const r = {
            left: box.left,
            top: box.top,
            right: box.right,
            bottom: box.bottom,
            width: 0,
            height: 0,
          };
          for (let p = el.parentElement; p; p = p.parentElement) {
            const o = getComputedStyle(p);
            if (o.overflowX === 'visible' && o.overflowY === 'visible') continue;
            const c = p.getBoundingClientRect();
            r.left = Math.max(r.left, c.left);
            r.top = Math.max(r.top, c.top);
            r.right = Math.min(r.right, c.right);
            r.bottom = Math.min(r.bottom, c.bottom);
          }
          r.width = r.right - r.left;
          r.height = r.bottom - r.top;
          // Visually hidden controls (1 px, clipped) and anything off screen are not under a finger.
          if (r.width <= 2 || r.height <= 2) continue;
          if (r.bottom <= 0 || r.top >= h || r.right <= 0 || r.left >= w) continue;
          // Only what a finger reaches: clipped layers («План» off focus) and controls under an overlay are not.
          const cx = Math.min(Math.max((r.left + r.right) / 2, 0), w - 1);
          const cy = Math.min(Math.max((r.top + r.bottom) / 2, 0), h - 1);
          const top = document.elementFromPoint(cx, cy);
          if (!top || !(el === top || el.contains(top))) continue;
          // 1 px for sub-pixel layout at large text sizes.
          const hit =
            r.left < insets.left - 1 ||
            r.right > w - insets.right + 1 ||
            (edge === 'top' && r.top < insets.top - 1) ||
            (edge === 'bottom' && r.bottom > h - insets.bottom + 1);
          if (hit) {
            const name = (el.getAttribute('aria-label') ?? el.textContent ?? el.tagName)
              .trim()
              .slice(0, 30);
            out.push(
              `${name} [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}]`,
            );
          }
        }
        return out;
      },
      { insets, edge },
    );
  await page.evaluate(() => window.scrollTo(0, 0));
  const top = await scan('top');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const bottom = await scan('bottom');
  await page.evaluate(() => window.scrollTo(0, 0));
  return [...top, ...bottom];
}

const cases: {
  name: string;
  viewport: { width: number; height: number };
  insets: Insets;
  layout: string;
  scale?: string;
}[] = [
  {
    name: 'portrait 390×844',
    viewport: { width: 390, height: 844 },
    insets: { top: 47, right: 0, bottom: 34, left: 0 },
    layout: 'phonePortrait',
  },
  {
    name: 'portrait 390×844 at 200 %',
    viewport: { width: 390, height: 844 },
    insets: { top: 47, right: 0, bottom: 34, left: 0 },
    layout: 'phonePortrait',
    scale: '200',
  },
  {
    name: 'landscape 844×390',
    viewport: { width: 844, height: 390 },
    insets: { top: 0, right: 47, bottom: 21, left: 47 },
    layout: 'phoneLandscape',
  },
];

/**
 * The buy card shows as the move starts, and the move then plays for a fixed span of motion time. Motion time grows by
 * at most MAX_FRAME_MS (100 ms) a frame, so below 10 fps the move's wall time grows with the frame time: on a loaded CI
 * runner the software-rendered landscape board took over 5 s (locally at 20× CPU throttle: 4.5 s, 34 frames).
 */
const SETTLED = { timeout: 20_000 };

for (const c of cases) {
  test(`${c.name}: no control inside the safe-area inset`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: c.viewport });
    try {
      if (c.scale)
        await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), c.scale);
      const page = await context.newPage();
      await setInsets(page, c.insets);
      await page.goto('/');
      await openPlay(page);
      await expect(page.getByRole('button', { name: 'Створити кімнату' })).toBeVisible();
      expect(await controlsInInsets(page, c.insets), 'hub').toEqual([]);

      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      const role = page.locator('.role-card').first();
      await expect(role).toBeVisible({ timeout: 20_000 });
      expect(await controlsInInsets(page, c.insets), 'role pick').toEqual([]);

      await role.click();
      await expect(page.locator(`main.screen.match.${c.layout}`)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      expect(await controlsInInsets(page, c.insets), 'match').toEqual([]);

      // A sticky decision card at the bottom: the buy card after the roll.
      await page.getByRole('button', { name: 'Кинути', exact: true }).click();
      const buy = page.getByRole('button', { name: /^Купити за / });
      await expect(buy).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      await expect(buy).toBeInViewport();
      expect(await controlsInInsets(page, c.insets), 'buy card').toEqual([]);
      // The card's buttons fit across: neither the page nor the landscape panel scrolls sideways.
      const sideways = await page.evaluate(() =>
        [document.documentElement, ...document.querySelectorAll('.match-area--panel')]
          .filter((e) => e.scrollWidth - e.clientWidth > 1)
          .map((e) => e.className || e.tagName),
      );
      expect(sideways).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
