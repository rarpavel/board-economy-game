/**
 * Network audit r1 M1 (scenario audit group 3 H2): a player whose own network is gone longer than the in-place
 * reconnect is told «Відновлюємо зв'язок…», not «Сервер оновлюється, годинник стоїть» (the match goes on meanwhile).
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

test('an offline player sees the reconnecting banner, not the server restart banner', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const host = await (await browser.newContext()).newPage();
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  try {
    const net = await relay(guest);
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.goto(`/?room=${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.getByRole('button', { name: 'Старт' }).click();
    const match = guest.getByTestId('match');
    await expect(match).toHaveAttribute('data-seat', /^\d+$/, { timeout: 20_000 });
    const seat = (await match.getAttribute('data-seat')) ?? '';
    await guest.waitForTimeout(6_000);

    await guestContext.setOffline(true);
    net.cut();
    // Past the in-place reconnect (≈6 s): the app's own restore runs, the device still offline.
    await guest.waitForTimeout(12_000);
    await expect(guest.getByText("Відновлюємо зв'язок…")).toBeVisible();
    await expect(guest.getByText('Сервер оновлюється, годинник стоїть')).toHaveCount(0);

    await guestContext.setOffline(false);
    net.open();
    await expect(match).toHaveAttribute('data-seat', seat, { timeout: 30_000 });
    const guestRow = host.locator(`[data-testid=player][data-seat="${seat}"]`);
    await expect(guestRow).toHaveAttribute('data-connected', 'true', { timeout: 30_000 });
  } finally {
    await host.context().close();
    await guestContext.close();
  }
});
