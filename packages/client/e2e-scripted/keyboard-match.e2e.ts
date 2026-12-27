/**
 * Issue 106: a match with the keyboard alone, from the hub to the results. No mouse, tap or script click anywhere: each
 * control is reached with Tab (so it is in the Tab order) and pressed with Enter or Space. On the way: a build, a
 * mortgage, a trade offer, a purchase, and a debt covered and paid. The auction's keys are in auction-keys.e2e.ts.
 *
 * The scripted dice (1 + 2) give neither a full group nor a debt, so the e2e server sets those up on request (POST
 * /e2e/build and /e2e/debt, `e2e-main.ts`). The match ends by «Здатися»: a whole match is 40 minutes.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { SETTLED } from './settled.ts';

const HOOKS = 'http://127.0.0.1:3578/e2e';

/** Tabs until `target` has the focus; more than `max` stops means that the keyboard does not reach it. */
async function tabTo(page: Page, target: Locator, what: string, max = 80): Promise<void> {
  await expect(target, what).toHaveCount(1, SETTLED);
  const stops: string[] = [];
  for (let i = 0; i <= max; i += 1) {
    if (await target.evaluate((e) => e === document.activeElement)) return;
    await page.keyboard.press('Tab');
    stops.push(
      await page.evaluate(() => (document.activeElement?.textContent ?? '').trim().slice(0, 24)),
    );
  }
  throw new Error(`the keyboard does not reach ${what}: ${stops.join(' | ')}`);
}

/** Reaches an enabled control with Tab and presses it with `key`. */
async function press(page: Page, target: Locator, what: string, key = 'Enter'): Promise<void> {
  await expect(target, what).not.toHaveAttribute('aria-disabled', 'true', SETTLED);
  await tabTo(page, target, what);
  await page.keyboard.press(key);
}

const button = (page: Page, name: string | RegExp): Locator =>
  page.getByRole('button', { name, exact: true });

/** Starts a solo match without timers from the hub; the role is the first card's. */
async function startSolo(page: Page): Promise<void> {
  await page.goto('/');
  const noTimers = page.getByTestId('solo-notimers').locator('input');
  await press(page, noTimers, '«Без таймерів»', 'Space');
  await expect(noTimers).toBeChecked();
  await press(page, button(page, 'Почати з ботами'), '«Почати з ботами»');
  await press(page, page.locator('.role-card').first(), 'the first role');
  await expect(button(page, 'Кинути')).toBeVisible(SETTLED);
  await still(page);
}

async function still(page: Page): Promise<void> {
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
}

async function hook(page: Page, name: 'build' | 'debt'): Promise<void> {
  const matchId = await page.evaluate(() => {
    const raw = sessionStorage.getItem('rollisle.seat') ?? localStorage.getItem('rollisle.seat');
    return raw === null ? '' : (JSON.parse(raw) as { matchId: string }).matchId;
  });
  const res = await page.request.post(`${HOOKS}/${name}`, { data: matchId });
  expect(await res.text()).toBe('ok');
}

/** «☰» → «Здатися» → confirm: the results. */
async function surrender(page: Page): Promise<void> {
  await press(page, page.getByTestId('menu-open'), '«☰»');
  await press(
    page,
    page.getByTestId('match-menu').getByRole('button', { name: 'Здатися', exact: true }),
    '«Здатися»',
  );
  await press(page, page.getByTestId('match-confirm-confirm'), 'the confirmation');
}

test('keyboard only: build, mortgage, offer a trade, roll, and surrender', async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await startSolo(page);
    await hook(page, 'build');

    // B opens the basket; one level on cell 1.
    await expect(page.locator('[data-key="build"]')).not.toHaveAttribute(
      'aria-disabled',
      'true',
      SETTLED,
    );
    await page.keyboard.press('KeyB');
    await press(page, page.locator('.basket .stepper[data-cell="1"]'), 'the level of cell 1');
    await press(page, button(page, 'Збудувати'), '«Збудувати»');
    const property = page.getByTestId('property');
    // A mortgage from «Моє майно».
    if (!(await property.isVisible()))
      await press(page, page.getByRole('tab', { name: 'Моє майно' }), 'the tab «Моє майно»');
    await expect(property.locator('li[data-cell="1"] .pips')).toHaveText('●', SETTLED);
    const row = property.locator('li[data-cell="11"]');
    await press(page, row.getByRole('button', { name: /^Заставити · \+/ }), '«Заставити»');
    await expect(row.getByRole('button', { name: /^Викупити · −/ })).toBeVisible(SETTLED);

    // T opens a draft: cell 9 for the sum the card offers.
    await page.keyboard.press('KeyT');
    const draft = page.getByTestId('trade-draft');
    await press(page, draft.locator('.trade-item[data-cell="9"]').first(), 'the holding to give');
    await press(page, draft.getByTestId('trade-range-set'), 'the sum');
    await press(page, draft.locator('.trade-send'), '«Надіслати»');
    await expect(draft).toHaveCount(0, SETTLED);

    await press(page, button(page, 'Кинути'), '«Кинути»');
    await expect(button(page, 'Кинути')).toHaveCount(0, SETTLED);
    await surrender(page);
    await expect(page.getByTestId('results')).toBeVisible(SETTLED);
  } finally {
    await context.close();
  }
});

test('keyboard only: cover a debt with mortgages and pay it', async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await startSolo(page);
    await hook(page, 'debt');
    await press(page, button(page, 'Кинути'), '«Кинути»');
    await expect(page.locator('.debt-card')).toBeVisible(SETTLED);
    await still(page);
    const pay = page.locator('.debt-card').getByRole('button', { name: 'Сплатити', exact: true });
    for (let i = 0; i < 4 && (await page.getByTestId('debt-step').isVisible()); i += 1) {
      const seq = await page.getByTestId('match').getAttribute('data-seq');
      await press(page, page.getByTestId('debt-step'), 'the debt’s step');
      await expect(page.getByTestId('match')).not.toHaveAttribute('data-seq', seq ?? '', SETTLED);
      if (!(await page.locator('.debt-card').isVisible())) break;
      if ((await pay.getAttribute('aria-disabled')) !== 'true') break;
    }
    if (await page.locator('.debt-card').isVisible()) await press(page, pay, '«Сплатити»');
    await expect(page.locator('.debt-card')).toHaveCount(0, SETTLED);
  } finally {
    await context.close();
  }
});

test('keyboard only: buy the holding the piece stands on', async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await startSolo(page);
    await press(page, button(page, 'Кинути'), '«Кинути»');
    await press(page, button(page, /^Купити за /), '«Купити»');
    await expect(page.getByTestId('property').locator('li[data-cell="3"]')).toHaveCount(1, SETTLED);
  } finally {
    await context.close();
  }
});
