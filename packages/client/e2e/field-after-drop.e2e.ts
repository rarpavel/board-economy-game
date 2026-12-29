/**
 * Spec §25 З740: the host drops out of the waiting room for longer than the match window, so the role goes to the guest
 * and the room gives the host's field back. Once the host is back in the role, the room is on their field again.
 */
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { openPlay } from './hub.ts';

/** The game server of this config (playwright.config.ts SERVER_PORT). */
const GAME_SOCKET = /:2577\//;

/** The page's game sockets through a relay that can drop them as a lost line (and refuse new ones while down). */
async function relay(page: Page): Promise<{ cut(): void; open(): void }> {
  let down = false;
  const live = new Set<WebSocketRoute>();
  await page.routeWebSocket(GAME_SOCKET, (ws) => {
    if (down) {
      void ws.close({ code: 4010 });
      return;
    }
    const server = ws.connectToServer();
    live.add(ws);
    ws.onClose(() => {
      live.delete(ws);
      void server.close();
    });
    server.onClose((code, reason) => {
      live.delete(ws);
      void ws.close({
        ...(code === undefined ? {} : { code }),
        ...(reason === undefined ? {} : { reason }),
      });
    });
  });
  await page.route(GAME_SOCKET, (route) =>
    down ? route.abort('internetdisconnected') : route.continue(),
  );
  return {
    cut() {
      down = true;
      for (const ws of live) void ws.close({ code: 4010 });
      live.clear();
    },
    open() {
      down = false;
    },
  };
}

test('a host back after 25 s offline gets their field back', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext();
  const guestContext = await browser.newContext();
  try {
    const host = await context.newPage();
    const net = await relay(host);
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = ((await host.getByTestId('room-code').textContent()) ?? '').trim();
    const guest = await guestContext.newPage();
    await guest.goto(`/r/${code}`);
    await expect(guest.getByTestId('room-field')).toHaveText('Поле: Україна');
    await host.getByTestId('room-field-change').click();
    await host.locator('[data-testid=field-picker] [data-field="skin.space"]').click();
    await expect(guest.getByTestId('room-field')).toHaveText('Поле: Далека колонія');
    // Past the SDK's 5 s minimum uptime, so the drop is a drop of a settled socket.
    await host.waitForTimeout(6_000);

    await context.setOffline(true);
    net.cut();
    await expect(guest.getByTestId('room-field')).toHaveText('Поле: Україна', { timeout: 35_000 });
    await expect(guest.getByTestId('room-field-change')).toBeVisible();

    await context.setOffline(false);
    net.open();
    await expect(guest.getByTestId('room-field-change')).toHaveCount(0, { timeout: 40_000 });
    await expect(guest.getByTestId('room-field')).toHaveText('Поле: Далека колонія');
    await expect(host.getByTestId('room-field')).toHaveText('Поле: Далека колонія');
  } finally {
    await context.close();
    await guestContext.close();
  }
});
