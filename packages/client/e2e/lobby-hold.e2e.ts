/**
 * Scenario audit r1 C-1: a host alone in the waiting room loses the network for longer than the match window (20 s),
 * as when the phone switched to a messenger to send the code. The room and its code wait; the host comes back into
 * the same room, not to the hub with «Немає зв'язку».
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

test('a host alone offline for 25 s comes back into the same waiting room', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext();
  const host = await context.newPage();
  try {
    const net = await relay(host);
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const codeCell = host.getByTestId('room-code');
    await expect(codeCell).toHaveText(/\S{6}/);
    const code = (await codeCell.textContent())?.trim() ?? '';
    // Past the SDK's 5 s minimum uptime, so the drop is a drop of a settled socket.
    await host.waitForTimeout(6_000);

    await context.setOffline(true);
    net.cut();
    await host.waitForTimeout(25_000);
    await expect(host.getByText("Відновлюємо зв'язок…").first()).toBeVisible();

    await context.setOffline(false);
    net.open();
    await expect(host.getByTestId('room-code')).toHaveText(code, { timeout: 40_000 });
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(1);
    await expect(host.getByText("Відновлюємо зв'язок…")).toHaveCount(0, { timeout: 20_000 });
    await expect(host.getByRole('button', { name: 'Старт' })).toBeVisible();

    // The code still brings a friend into this room.
    const guest = await (await browser.newContext()).newPage();
    await guest.goto(`/?room=${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await guest.context().close();
  } finally {
    await context.close();
  }
});
