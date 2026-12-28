/**
 * Spec §25 З660: the host opens «QR-код» on a phone; the code fits the screen, a friend who comes in is counted under
 * it, and it closes by itself when the last seat is taken, leaving «Старт» at hand.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

for (const viewport of [
  { width: 360, height: 640 },
  { width: 640, height: 360 },
]) {
  test(`QR code of the room on a ${viewport.width}×${viewport.height} phone`, async ({
    browser,
  }) => {
    const phone = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
    try {
      const host = await phone.newPage();
      await host.goto('/');
      await openPlay(host);
      await host.getByRole('button', { name: 'Створити кімнату' }).click();
      const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
      await host.getByTestId('room-qr-open').click();
      const qr = host.getByRole('img', { name: `QR-код із посиланням у кімнату ${code}` });
      await expect(qr).toBeInViewport({ ratio: 1 });
      const box = await qr.boundingBox();
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(200);
      await expect(host.getByTestId('room-qr-count')).toHaveText('У кімнаті 1 з 4');

      for (let i = 0; i < 3; i++) {
        // Each friend is a new person: a page of the same context would be the same player.
        const friend = await (await browser.newContext()).newPage();
        await friend.goto(`/r/${code}`);
        await expect(friend.getByTestId('room-code')).toHaveText(code);
        if (i < 2) {
          await expect(host.getByTestId('room-qr-count')).toHaveText(`У кімнаті ${i + 2} з 4`);
        }
      }
      await expect(host.getByTestId('room-qr')).toHaveCount(0);
      await expect(host.getByTestId('room-qr-open')).toHaveCount(0);
      await expect(host.getByTestId('room-start')).toBeInViewport();
    } finally {
      for (const context of browser.contexts()) await context.close();
    }
  });
}
