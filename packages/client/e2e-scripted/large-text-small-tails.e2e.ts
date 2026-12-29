/**
 * Spec §25 З1090: at 200 % text on a 360×640 phone the hub tiles' icons keep to their boxes, a hint of the first games
 * reads whole over the dock with five players, the seconds stay inside the timer's ring, and the menu's «Surrender» and
 * «Leave» break no word. English, where the words are longest. No server: the match runs on the page.
 */
import { expect, test, type Locator } from '@playwright/test';

const PEOPLE = 5;
test.use({
  viewport: { width: 360, height: 640 },
  hasTouch: true,
  isMobile: true,
  locale: 'en-US',
});

interface Box {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}
const boxOf = (target: Locator): Promise<Box> =>
  target.evaluate((e) => {
    const { top, bottom, left, right } = e.getBoundingClientRect();
    return { top, bottom, left, right };
  });
const inside = (inner: Box, outer: Box): boolean =>
  inner.top >= outer.top - 1 &&
  inner.bottom <= outer.bottom + 1 &&
  inner.left >= outer.left - 1 &&
  inner.right <= outer.right + 1;

test('EN 360×640 at 200 %: hub icons, hint, timer ring and the menu’s way out', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.addInitScript(() => {
    localStorage.setItem('rl.locale', 'en');
    localStorage.setItem('rl.onboarded', '1');
    localStorage.setItem('rl.hints', '0');
    localStorage.setItem('rl.textScale', '200');
    localStorage.setItem('rl.motion', 'none');
  });
  await page.goto('/');
  const tileIcons = page.locator('.hub-tile-icon');
  await expect(tileIcons.first()).toBeVisible();
  for (const icon of await tileIcons.all())
    expect(
      inside(await boxOf(icon.locator('.rl-icon')), await boxOf(icon)),
      'the icon in its box',
    ).toBe(true);

  await page.getByRole('button', { name: /^Play/ }).first().click();
  await page.getByTestId('together-open').click();
  const names = page.getByTestId('together-name');
  await expect(names.first()).toBeVisible();
  const more = page.locator('.together-form').getByRole('button', { name: /\+$/ }).first();
  while ((await names.count()) < PEOPLE) await more.click();
  await page.getByTestId('together-start').click();
  const take = page.getByTestId('pass-take');
  const role = page.locator('.role-card:visible').first();
  const roll = page.getByRole('button', { name: 'Roll', exact: true });
  await expect(async () => {
    if (await take.isVisible()) await take.click({ timeout: 2000 });
    else if (await role.isVisible()) await role.click({ timeout: 2000 });
    expect(await roll.isVisible()).toBe(true);
  }).toPass({ timeout: 90_000 });

  // The markup of HintCard and TimerRing: a match on one device has neither hints nor deadlines.
  await page.evaluate(() => {
    const slot = document.querySelector('.card-slot');
    if (slot === null) throw new Error('no card slot');
    const hint = document.createElement('aside');
    hint.className = 'hint-card';
    hint.dataset.testid = 'hint-test';
    const text = document.createElement('p');
    text.textContent = 'Collect the group: rent ×2 and you can build';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'rl-btn2';
    button.textContent = 'Open the ledger';
    hint.append(text, button);
    slot.append(hint);
    const ring = document.createElement('span');
    ring.className = 'timer';
    ring.dataset.testid = 'ring-test';
    ring.style.position = 'fixed';
    ring.innerHTML = '<span class="sec long">5:30</span><span class="sec">59</span>';
    document.querySelector('.screen.match')?.append(ring);
  });
  const hint = page.getByTestId('hint-test');
  const dock = page.getByTestId('dock-slots');
  await expect
    .poll(
      async () => {
        const [text, hud, slots] = [
          await boxOf(hint.locator('p')),
          await boxOf(page.locator('.match-hud')),
          await boxOf(dock),
        ];
        return text.top >= hud.bottom - 1 && text.bottom <= slots.top + 1 && slots.bottom <= 641;
      },
      { message: 'the hint between the HUD and the dock, the dock on the screen' },
    )
    .toBe(true);
  for (const digits of await page.getByTestId('ring-test').locator('.sec').all()) {
    const { left, right } = await boxOf(digits);
    expect(right - left, 'the digits inside the 36 px ring').toBeLessThanOrEqual(36);
  }
  await page.evaluate(() => {
    document.querySelector('[data-testid=hint-test]')?.remove();
    document.querySelector('[data-testid=ring-test]')?.remove();
  });

  await page.getByTestId('menu-open').click();
  const exits = page.locator('.match-menu-exit > button');
  await expect(exits.first()).toBeVisible();
  for (const button of await exits.all()) {
    const lines = await button.evaluate((b) => {
      const range = document.createRange();
      range.selectNodeContents(b.lastChild ?? b);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    });
    const words = ((await button.textContent()) ?? '').trim().split(/\s+/).length;
    expect(lines, 'a line breaks only between words').toBeLessThanOrEqual(words);
  }
  await page.screenshot({ path: test.info().outputPath('menu-en-200.png') });
});
