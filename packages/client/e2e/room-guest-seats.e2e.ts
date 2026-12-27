/** Spec §25 З464: on a 360×640 phone a guest sees who is in the room without a scroll; the code comes after. */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('a guest on a small phone sees the people in the room first', async ({ browser }) => {
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext({
    viewport: { width: 360, height: 640 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const host = await hostContext.newPage();
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = ((await host.getByTestId('room-code').textContent()) ?? '').trim();
    const guest = await guestContext.newPage();
    await guest.goto(`/r/${code}`);
    const members = guest.locator('[data-testid=seat][data-kind=member]');
    await expect(members).toHaveCount(2);
    for (const row of await members.all()) await expect(row).toBeInViewport({ ratio: 1 });
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});
