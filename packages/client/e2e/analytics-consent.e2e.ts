/**
 * Issue 100 decisions 4–5 (D244): from app open to the hub nothing reaches `/api/events`; the consent card comes on the
 * hub once the solo fork is answered (here it was seen before), and «Погодитися» sends the buffered events in order. The server's analytics
 * routes are mocked here (they need the DB); `e2e-db` covers the server side.
 */
import { expect, test, type Page } from '@playwright/test';

interface Sent {
  readonly name: string;
  readonly props: Record<string, unknown>;
}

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

test('no event before consent; «Погодитися» sends the onboarding in order', async ({ browser }) => {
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
    await card.getByRole('button', { name: 'Погодитися' }).click();
    await expect(card).toHaveCount(0);
    await expect.poll(() => batches.length).toBeGreaterThan(0);
    const sent = batches.flat();
    expect(
      sent.map((e) => (e.name === 'app_open' ? e.name : `${e.props['step']}:${e.props['action']}`)),
    ).toEqual([
      'app_open',
      'lang:shown',
      'lang:done',
      'age:shown',
      'age:done',
      'nick:shown',
      'nick:done',
    ]);
    expect(sent[0]?.props).toEqual({ is_new: true, days_since_last: null, entry: 'direct' });
    expect(counters).toEqual(['/api/counters/consent-granted']);
    // Never the nick or the birth answer (texts-v1 §10).
    expect(JSON.stringify(sent)).not.toContain(nick);
    expect(JSON.stringify(sent)).not.toMatch(/birth|month|year|minor/);
  } finally {
    await context.close();
  }
});

test('«Не зараз» wipes the buffer and nothing is sent later', async ({ browser }) => {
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
    expect(await page.evaluate(() => localStorage.getItem('rl.analytics.buffer'))).toBeNull();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Як граємо?' })).toBeVisible();
    await expect(page.getByTestId('consent-card')).toHaveCount(0);
    expect(batches).toEqual([]);
    expect(counters).toEqual(['/api/counters/consent-later']);
  } finally {
    await context.close();
  }
});
