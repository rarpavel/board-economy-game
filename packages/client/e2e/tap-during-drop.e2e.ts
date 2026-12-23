/**
 * Network audit r1 L4: a tap made while the connection is down is not lost. The drop here outlasts the in-place
 * reconnect, so the client rejoins on a new connection; the roll tapped meanwhile is sent then and played.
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

async function openJournal(page: Page): Promise<void> {
  if ((await page.getByTestId('journal').count()) === 0)
    await page.getByTestId('dock-journal').click({ timeout: 1_000 });
}

test('a roll tapped during a drop is played after the rejoin', async ({ browser }) => {
  test.setTimeout(150_000);
  const host = await (await browser.newContext()).newPage();
  const guest = await (await browser.newContext()).newPage();
  try {
    const net = await relay(guest);
    await host.goto('/');
    await openPlay(host);
    // Two seats, both people: the turns go host, guest, host…
    await host.getByRole('button', { name: 'Місця −' }).click();
    await host.getByRole('button', { name: 'Місця −' }).click();
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.goto(`/?room=${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.getByRole('button', { name: 'Старт' }).click();
    for (const p of [host, guest]) await p.locator('.role-card').first().click({ timeout: 30_000 });
    // The host plays its turns (roll, buy, end), so the table reaches the guest's turn.
    const hostMove = host
      .getByRole('button', { name: /^(Кинути|Купити за|Завершити хід)/ })
      .first();
    const roll = guest.getByRole('button', { name: 'Кинути', exact: true });
    await expect(async () => {
      if (await hostMove.isVisible()) await hostMove.click({ timeout: 1_000 });
      await expect(roll).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 90_000 });
    net.cut();
    // The tap comes while the socket is gone (the banner may already say the server is restoring).
    await guest.waitForTimeout(1_500);
    await roll.click();
    await guest.waitForTimeout(6_000);
    net.open();

    // The guest's roll reaches the table: the host's journal has it.
    const own = (await guest.locator('[data-testid="player"].you .nick').textContent()) ?? '';
    const escaped = own.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await expect(async () => {
      await openJournal(host);
      await expect(
        host
          .getByTestId('journal')
          .locator('li')
          .filter({ hasText: new RegExp(`^${escaped}: \\d і \\d, клітинка: `) }),
      ).not.toHaveCount(0, { timeout: 1_000 });
    }).toPass({ timeout: 25_000 });
  } finally {
    await host.context().close();
    await guest.context().close();
  }
});
