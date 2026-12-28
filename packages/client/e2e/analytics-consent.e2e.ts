/**
 * Issue 100 decisions 4–5 (D244, D767): from app open to the hub nothing is recorded, on the device either; the consent
 * card comes on the hub once the solo fork is answered (here it was seen before), and events start after «Погодитися». The server's analytics
 * routes are mocked here (they need the DB); `e2e-db` covers the server side.
 */
import { expect, test, type Page } from '@playwright/test';

interface Sent {
  readonly name: string;
  readonly props: Record<string, unknown>;
}

const kept = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    Object.keys(localStorage).filter(
      (k) => k === 'rl.analytics.buffer' || k === 'rl.analytics.open',
    ),
  );

async function mockAnalytics(page: Page) {
  const batches: Sent[][] = [];
  const counters: string[] = [];
  let consent = false;
  await page.route('**/api/events', async (route) => {
    batches.push((route.request().postDataJSON() as { events: Sent[] }).events);
    await route.fulfill({ status: 204 });
  });
  await page.route('**/api/profile/analytics-consent', async (route) => {
    if (route.request().method() === 'PUT') {
      consent = (route.request().postDataJSON() as { consent: boolean }).consent;
      await route.fulfill({ status: 204 });
    } else await route.fulfill({ json: { consent } });
  });
  await page.route('**/api/counters/*', async (route) => {
    counters.push(new URL(route.request().url()).pathname);
    await route.fulfill({ status: 204 });
  });
  return { batches, counters };
}

test('nothing is recorded before consent; after «Погодитися» only what comes later is sent', async ({
  browser,
}) => {
  const context = await browser.newContext({
    // UI redesign S10: both answers of the solo fork start a match, so these tests skip it (as after a first offer
    // seen before); its events and the card hidden while it is up are covered in Fork and ConsentCard unit tests.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: 'http://127.0.0.1:5183',
          localStorage: [{ name: 'rl.firstOfferSeen', value: '1' }],
        },
      ],
    },
    viewport: { width: 360, height: 640 },
  });
  const page = await context.newPage();
  try {
    const { batches, counters } = await mockAnalytics(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Українська' }).click();
    await page.getByTestId('birth-month').selectOption('3');
    await page.getByTestId('birth-year').selectOption('2000');
    await page.getByRole('button', { name: 'Далі' }).click();
    await expect(page.getByRole('heading', { name: 'Як тебе звати в грі?' })).toBeVisible();
    const nick = (await page.getByTestId('nick').textContent()) ?? '';
    expect(nick).not.toBe('');
    await page.getByRole('button', { name: 'Далі' }).click();
    await expect(page.getByTestId('onb-fork')).toHaveCount(0);

    const card = page.getByTestId('consent-card');
    await expect(card).toBeVisible();
    expect(batches).toEqual([]);
    expect(await kept(page)).toEqual([]);
    await card.getByRole('button', { name: 'Погодитися' }).click();
    await expect(card).toHaveCount(0);
    // The next visit is the first one recorded; hiding the page sends it.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Як граємо?' })).toBeVisible();
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(() => batches.flat().map((e) => e.name)).toContain('app_open');
    const sent = batches.flat();
    expect(sent.filter((e) => e.name === 'onboarding_step')).toEqual([]);
    expect(sent.find((e) => e.name === 'app_open')?.props).toEqual({
      is_new: true,
      days_since_last: null,
      entry: 'direct',
    });
    expect(counters).toEqual(['/api/counters/consent-granted']);
    // Never the nick or the birth answer (texts-v1 §10).
    expect(JSON.stringify(sent)).not.toContain(nick);
    expect(JSON.stringify(sent)).not.toMatch(/birth|month|year|minor/);
  } finally {
    await context.close();
  }
});

test('«Не зараз»: nothing is kept and nothing is sent later', async ({ browser }) => {
  const context = await browser.newContext({
    // UI redesign S10: both answers of the solo fork start a match, so these tests skip it (as after a first offer
    // seen before); its events and the card hidden while it is up are covered in Fork and ConsentCard unit tests.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: 'http://127.0.0.1:5183',
          localStorage: [{ name: 'rl.firstOfferSeen', value: '1' }],
        },
      ],
    },
    viewport: { width: 360, height: 640 },
  });
  const page = await context.newPage();
  try {
    const { batches, counters } = await mockAnalytics(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Українська' }).click();
    await page.getByTestId('birth-month').selectOption('3');
    await page.getByTestId('birth-year').selectOption('2000');
    await page.getByRole('button', { name: 'Далі' }).click();
    await page.getByRole('button', { name: 'Далі' }).click();
    await page.getByTestId('consent-card').getByRole('button', { name: 'Не зараз' }).click();
    await expect(page.getByTestId('consent-card')).toHaveCount(0);
    expect(await kept(page)).toEqual([]);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Як граємо?' })).toBeVisible();
    await expect(page.getByTestId('consent-card')).toHaveCount(0);
    expect(batches).toEqual([]);
    expect(counters).toEqual(['/api/counters/consent-later']);
  } finally {
    await context.close();
  }
});
