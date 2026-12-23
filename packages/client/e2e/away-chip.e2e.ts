/**
 * Scenario audit r1 group 3 M2: when a player drops, the others read it on that player's chip («без зв'язку»), and
 * «грає бот» once the substitute takes the seat; it goes when the player is back.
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

test('the others read on the chip that a player is away', async ({ browser }) => {
  test.setTimeout(150_000);
  const host = await (
    await browser.newContext({ viewport: { width: 390, height: 844 } })
  ).newPage();
  const guest = await (await browser.newContext()).newPage();
  try {
    const net = await relay(guest);
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.goto(`/?room=${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.getByRole('button', { name: 'Старт' }).click();
    for (const p of [host, guest]) await p.locator('.role-card').first().click({ timeout: 30_000 });
    const match = guest.getByTestId('match');
    await expect(match).toHaveAttribute('data-seat', /^\d+$/, { timeout: 30_000 });
    const seat = (await match.getAttribute('data-seat')) ?? '';
    const chip = host.locator(`[data-testid=player][data-seat="${seat}"]`);
    await expect(chip.getByTestId('away')).toHaveCount(0);

    net.cut();
    await expect(chip.getByTestId('away')).toHaveText("без зв'язку", { timeout: 30_000 });
    await expect(chip.getByTestId('away')).toBeVisible();
    await host.screenshot({ path: test.info().outputPath('away.png') });
    // The disconnect budget runs out: the substitute plays the seat.
    await expect(chip.getByTestId('away')).toHaveText('грає бот', { timeout: 90_000 });
    await host.screenshot({ path: test.info().outputPath('bot.png') });
    net.open();
  } finally {
    await host.context().close();
    await guest.context().close();
  }
});
