/**
 * Scenario audit r5 g1 C-1 (З365, З366): a guest offline past the match window (20 s) at «Старт». The host is asked
 * first; the match keeps the guest's seat (a substitute bot plays it), and the guest, back online, sits in it.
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
  test(`«Старт» asks about a guest who is offline, the guest comes back to its seat (${size.width})`, async ({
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
      await expect(ask).toContainText('за них гратиме бот');
      const box = await ask.boundingBox();
      expect(box !== null && box.x >= 0 && box.x + box.width <= size.width).toBe(true);
      await host.getByTestId('start-away-cancel').click();
      await expect(ask).toHaveCount(0);
      await expect(host.getByTestId('room-code')).toHaveText(code);

      // Past the match window (20 s): the guest is away from the waiting room.
      await host.waitForTimeout(22_000);
      await host.getByRole('button', { name: 'Старт', exact: true }).click();
      await host.getByTestId('start-away-confirm').click();
      await expect(host.getByTestId('room-code')).toHaveCount(0, { timeout: 15_000 });

      await guestCtx.setOffline(false);
      net.open();
      const match = guest.getByTestId('match');
      await expect(match).toHaveAttribute('data-seat', /^\d+$/, { timeout: 60_000 });
      const hostSeat = await host.getByTestId('match').getAttribute('data-seat');
      expect(await match.getAttribute('data-seat')).not.toBe(hostSeat);
      await expect(guest.getByText('Цієї кімнати вже немає')).toHaveCount(0);
      await expect(guest.getByText(/Партія вже йде/)).toHaveCount(0);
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
