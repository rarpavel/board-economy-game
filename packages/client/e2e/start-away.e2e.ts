/**
 * Scenario audit r5 g1 C-1 (З365): a guest offline past the match window (20 s) loses the seat to a bot at «Старт».
 * The host is asked first; the guest, back online, reads that the match runs, not that the room is gone.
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

for (const size of [
  { width: 360, height: 640 },
  { width: 1440, height: 900 },
]) {
  test(`«Старт» asks about a guest who is offline, the guest reads «Партія вже йде» (${size.width})`, async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const hostCtx = await browser.newContext({ viewport: size });
    const guestCtx = await browser.newContext({ viewport: size });
    try {
      const host = await hostCtx.newPage();
      await host.goto('/');
      await openPlay(host);
      await host.getByRole('button', { name: 'Створити кімнату' }).click();
      const codeCell = host.getByTestId('room-code');
      await expect(codeCell).toHaveText(/\S{6}/);
      const code = (await codeCell.textContent())?.trim() ?? '';

      const guest = await guestCtx.newPage();
      const net = await relay(guest);
      await guest.goto(`/?room=${code}`);
      await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
      // Past the SDK's 5 s minimum uptime, so the drop is a drop of a settled socket.
      await guest.waitForTimeout(6_000);
      await guestCtx.setOffline(true);
      net.cut();
      await expect(host.getByText("Відновлюємо зв'язок…").first()).toBeVisible({ timeout: 15_000 });

      // «Зачекати» keeps the room as it is.
      await host.getByRole('button', { name: 'Старт', exact: true }).click();
      const ask = host.getByTestId('start-away');
      await expect(ask).toBeVisible();
      await expect(ask).toContainText("Не на зв'язку:");
      await expect(ask).toContainText('на їхнє місце може сісти бот');
      const box = await ask.boundingBox();
      expect(box !== null && box.x >= 0 && box.x + box.width <= size.width).toBe(true);
      await host.getByTestId('start-away-cancel').click();
      await expect(ask).toHaveCount(0);
      await expect(host.getByTestId('room-code')).toHaveText(code);

      // Past the match window (20 s): the start gives the seat to a bot.
      await host.waitForTimeout(22_000);
      await host.getByRole('button', { name: 'Старт', exact: true }).click();
      await host.getByTestId('start-away-confirm').click();
      await expect(host.getByTestId('room-code')).toHaveCount(0, { timeout: 15_000 });

      await guestCtx.setOffline(false);
      net.open();
      await expect(guest.getByText(/Партія вже йде/).first()).toBeVisible({ timeout: 60_000 });
      await expect(guest.getByText('Цієї кімнати вже немає')).toHaveCount(0);
    } finally {
      await hostCtx.close();
      await guestCtx.close();
    }
  });
}

test('«Старт» with everyone connected starts without asking', async ({ browser }) => {
  test.setTimeout(60_000);
  const ctx = await browser.newContext();
  try {
    const host = await ctx.newPage();
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    await expect(host.getByTestId('room-code')).toHaveText(/\S{6}/);
    await host.getByRole('button', { name: 'Старт', exact: true }).click();
    await expect(host.getByTestId('start-away')).toHaveCount(0);
    await expect(host.getByTestId('room-code')).toHaveCount(0, { timeout: 15_000 });
  } finally {
    await ctx.close();
  }
});
