/**
 * Network audit r1 H1: a 2 s drop of the game socket (Wi-Fi → LTE, a lift) reconnects in place, and the server
 * sends `welcome` again. The match screen must stay: no «Щось зламалось», the same seat, the board still drawn.
 */
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { openPlay } from './hub.ts';

/** The game server of this config (playwright.config.ts SERVER_PORT). */
const GAME_SOCKET = /:2577\//;

interface Relay {
  /** Drops every live socket as a network loss (the SDK reconnects in place) and refuses new ones. */
  cut(): void;
  open(): void;
}

/** Routes the page's game sockets through a relay that can drop them. */
async function relay(page: Page): Promise<Relay> {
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
  return {
    cut() {
      down = true;
      // 4010: Colyseus reads it as a dropped connection, not a leave, and reconnects in place.
      for (const ws of live) void ws.close({ code: 4010 });
      live.clear();
    },
    open() {
      down = false;
    },
  };
}

test('a 2 s drop of the socket keeps the match screen', async ({ browser }) => {
  test.setTimeout(90_000);
  const host = await (await browser.newContext()).newPage();
  const guest = await (await browser.newContext()).newPage();
  const errors: string[] = [];
  guest.on('pageerror', (e) => errors.push(e.message));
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
    await expect(guest.locator('canvas').first()).toBeVisible({ timeout: 20_000 });
    // The SDK reconnects in place only to a room joined at least 5 s ago (its minUptime).
    await guest.waitForTimeout(6_000);

    net.cut();
    await guest.waitForTimeout(2_000);
    net.open();

    // The SDK reconnects within a few seconds; the welcome that follows must not tear the board down.
    const guestRow = host.locator(`[data-testid=player][data-seat="${seat}"]`);
    await expect(guestRow).toHaveAttribute('data-connected', 'true', { timeout: 20_000 });
    await guest.waitForTimeout(6_000);
    await expect(guest.getByTestId('crash')).toHaveCount(0);
    await expect(match).toHaveAttribute('data-seat', seat);
    await expect(guest.locator('canvas').first()).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await host.context().close();
    await guest.context().close();
  }
});
