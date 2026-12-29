import { expect, test, type Locator, type Page } from '@playwright/test';

/** Spec §25 З1002–З1003: five people round one 360×640 phone at 200 % text. No server: the match runs on the page. */
const PEOPLE = 5;
test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });

/** Whether a tap in the middle of `target` lands on it, not on something over it or past the screen's edge. */
const takesTap = (target: Locator): Promise<boolean> =>
  target.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return r.left >= 0 && r.right <= innerWidth && hit !== null && e.contains(hit);
  });
const slidesSideways = (target: Locator): Promise<boolean> =>
  target.evaluate((e) => e.scrollWidth > e.clientWidth + 1);

async function toFirstTurn(page: Page): Promise<void> {
  const take = page.getByTestId('pass-take');
  const role = page.locator('.role-card:visible').first();
  const roll = page.getByRole('button', { name: 'Кинути', exact: true });
  await expect(take).toBeVisible({ timeout: 20_000 });
  expect(await takesTap(take), '«Це я» is in view without scrolling').toBe(true);
  await expect(async () => {
    if (await take.isVisible()) await take.click({ timeout: 2000 });
    else if (await role.isVisible()) await role.click({ timeout: 2000 });
    expect(await roll.isVisible()).toBe(true);
  }).toPass({ timeout: 60_000 });
}

test('five people on one 360×640 phone at 200 %: the form, «Передай телефон» and a trade fit', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('rl.onboarded', '1');
    localStorage.setItem('rl.hints', '0');
    localStorage.setItem('rl.textScale', '200');
    localStorage.setItem('rl.motion', 'none');
  });
  await page.goto('/');
  await page
    .getByRole('button', { name: /^Грати/ })
    .first()
    .click();
  await page.getByTestId('together-open').click();
  const more = page.getByRole('button', { name: 'Людей за пристроєм +' });
  await expect(more).toBeVisible();
  for (let n = 2; n < PEOPLE; n++) await more.click();
  await expect(page.getByTestId('together-name')).toHaveCount(PEOPLE);
  expect(await slidesSideways(page.locator('.together-form'))).toBe(false);
  for (const name of await page.getByTestId('together-name').all())
    expect(await slidesSideways(name), 'a name’s hint is not cut').toBe(false);
  await page.getByTestId('together-start').click();
  await toFirstTurn(page);

  // З1003: five chips in one row lay over «☰» at the usual text size too, all match long.
  const menu = page.locator('.match-menu-open');
  for (const scale of [100, 120, 200]) {
    await page.evaluate((s) => {
      const root = document.documentElement;
      root.style.setProperty('--text-scale', String(s / 100));
      root.toggleAttribute('data-text-grown', s >= 120);
      root.toggleAttribute('data-text-large', s >= 150);
    }, scale);
    await expect.poll(() => takesTap(menu), { message: `«☰» at ${scale} %` }).toBe(true);
  }

  await page
    .getByTestId('dock-slots')
    .getByRole('button', { name: /^Обмін/ })
    .click();
  const draft = page.getByTestId('trade-draft');
  await expect(draft).toBeVisible();
  expect(await slidesSideways(page.locator('.card-slot'))).toBe(false);
  expect(await takesTap(menu), 'the chips leave «☰» free').toBe(true);
  expect(await takesTap(draft.locator('.rib .close'))).toBe(true);
});
