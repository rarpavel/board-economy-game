/**
 * Scenario audit r2 group 1 M-4 (З111): a room created for 4 takes a fifth friend. The host adds a seat in the
 * waiting room; the guest sees it. Checked on a 360×640 phone in Ukrainian and on desktop in English.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

const CASES = [
  {
    name: 'phone uk',
    viewport: { width: 360, height: 640 },
    locale: 'uk-UA',
    create: 'Створити кімнату',
    seats: 'Місця',
    count: 'У кімнаті 2 з 5',
  },
  {
    name: 'desktop en',
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    create: 'Create a room',
    seats: 'Seats',
    count: '2 of 5 in the room',
  },
] as const;

for (const c of CASES) {
  test(`the host adds a seat to the waiting room (${c.name})`, async ({ browser }) => {
    const hostContext = await browser.newContext({ locale: c.locale, viewport: c.viewport });
    const guestContext = await browser.newContext({
      locale: c.locale,
      viewport: { width: 390, height: 844 },
    });
    try {
      const host = await hostContext.newPage();
      await host.goto('/');
      await openPlay(host);
      await host.getByRole('button', { name: c.create }).click();
      const code = ((await host.getByTestId('room-code').textContent()) ?? '').trim();
      const guest = await guestContext.newPage();
      await guest.goto(`/r/${code}`);
      await expect(guest.getByTestId('room-count')).toBeVisible({ timeout: 15_000 });
      // The guest has no seat control.
      await expect(guest.getByTestId('room-seats')).toHaveCount(0);

      const plus = host.getByRole('button', { name: `${c.seats} +` });
      await plus.scrollIntoViewIfNeeded();
      const box = await plus.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(c.viewport.width);
      await plus.click();
      await expect(host.getByTestId('room-seats')).toHaveText('5');
      await expect(guest.getByTestId('room-count')).toHaveText(c.count);
      await expect(guest.getByTestId('seat')).toHaveCount(5);
      // Never below the people in the room: 2 is the floor here.
      const minus = host.getByRole('button', { name: `${c.seats} −` });
      // One step at a time: the value comes back from the room.
      for (const n of ['4', '3', '2']) {
        await minus.click();
        await expect(host.getByTestId('room-seats')).toHaveText(n);
      }
      await expect(host.getByTestId('room-seats')).toHaveText('2');
      await expect(minus).toBeDisabled();
      await expect(guest.getByTestId('seat')).toHaveCount(2);
      await plus.click();
      await expect(guest.getByTestId('seat')).toHaveCount(3);
      await host.screenshot({
        path: test.info().outputPath(`room-seats-host-${c.viewport.width}.png`),
      });
      await guest.screenshot({ path: test.info().outputPath('room-seats-guest-390.png') });
    } finally {
      await hostContext.close();
      await guestContext.close();
    }
  });
}
