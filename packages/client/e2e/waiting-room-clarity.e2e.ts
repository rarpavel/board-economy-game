/**
 * Clarity audit r1 H6, scenario audit r1 M-2 and group 2 M2: the waiting room says how many people are in, that we
 * wait for friends, who starts the game (first line for a guest on a 360×640 phone), and that the link was copied.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('the waiting room tells host and guest what is going on', async ({ browser }) => {
  const hostContext = await browser.newContext({
    permissions: ['clipboard-read', 'clipboard-write'],
  });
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
    await expect(host.getByTestId('room-count')).toHaveText('У кімнаті 1 з 4');
    await expect(host.getByTestId('room-status')).toHaveText(
      "Чекаємо друзів. Коли хтось зайде, він з'явиться тут",
    );
    // An open seat is no button.
    await expect(host.locator('[data-testid=seat][data-kind=free] svg')).toHaveCount(0);

    await host.getByTestId('room-copy').click();
    await expect(host.getByTestId('room-copy')).toHaveText('Скопійовано');
    expect(await host.evaluate(() => navigator.clipboard.readText())).toContain(code);
    await expect(host.getByTestId('room-copy')).toHaveText('Копіювати посилання', {
      timeout: 5_000,
    });

    const guest = await guestContext.newPage();
    await guest.goto(`/r/${code}`);
    const wait = guest.getByTestId('room-wait-host');
    await expect(wait).toHaveText(/^Чекаємо, поки .+ почне гру$/);
    await expect(wait).toBeInViewport();
    await expect(host.getByTestId('room-count')).toHaveText('У кімнаті 2 з 4');
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});
