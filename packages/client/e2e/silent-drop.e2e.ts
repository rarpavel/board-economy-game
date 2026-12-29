/**
 * Network audit r1 M2: the game socket goes silent without a close (the phone changed networks, a NAT forgot the
 * flow). Nothing reaches either side and no close arrives. The client must notice it by itself within seconds,
 * show «Відновлюємо зв'язок…» and come back, instead of a frozen screen for 30–40 s.
 */
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { openPlay } from './hub.ts';

/** The game server of this config (playwright.config.ts SERVER_PORT). */
const GAME_SOCKET = /:2577\//;

/** Routes the page's game sockets through a relay that can make the live ones a black hole. */
async function relay(page: Page): Promise<{ mute(): void }> {
  const live = new Set<WebSocketRoute>();
  const muted = new WeakSet<WebSocketRoute>();
  await page.routeWebSocket(GAME_SOCKET, (ws) => {
    const server = ws.connectToServer();
    live.add(ws);
    ws.onMessage((m) => {
      if (!muted.has(ws)) server.send(m);
    });
    server.onMessage((m) => {
      if (!muted.has(ws)) ws.send(m);
    });
    ws.onClose(() => {
      live.delete(ws);
      // A black hole carries no close to the server either. On a real one the server's ping ends the old socket in under
      // 10 s; here Playwright's own socket keeps answering it, so the server holds the old one for its full 15 s wait and
      // the client then comes back by seat: the longest way back.
      if (!muted.has(ws)) void server.close();
    });
    server.onClose((code, reason) => {
      live.delete(ws);
      // A black hole carries no close either.
      if (muted.has(ws)) return;
      void ws.close({
        ...(code === undefined ? {} : { code }),
        ...(reason === undefined ? {} : { reason }),
      });
    });
  });
  return {
    mute() {
      for (const ws of live) muted.add(ws);
      live.clear();
    },
  };
}

test('a silent socket is noticed and the player comes back', async ({ browser }) => {
  test.setTimeout(180_000);
  const host = await (await browser.newContext()).newPage();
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
    const match = guest.getByTestId('match');
    await expect(match).toHaveAttribute('data-seat', /^\d+$/, { timeout: 20_000 });
    const seat = (await match.getAttribute('data-seat')) ?? '';
    // The SDK reconnects in place only to a room joined at least 5 s ago (its minUptime).
    await guest.waitForTimeout(6_000);

    net.mute();
    // Ping every 3 s, silence 10 s after the first unanswered one (12–15 s): well under the 30–40 s of the audit.
    await expect(guest.getByText("Відновлюємо зв'язок…")).toBeVisible({ timeout: 20_000 });

    const guestRow = host.locator(`[data-testid=player][data-seat="${seat}"]`);
    await expect(guestRow).toHaveAttribute('data-connected', 'true', { timeout: 40_000 });
    await expect(match).toHaveAttribute('data-seat', seat);
    await expect(guest.getByText("Відновлюємо зв'язок…")).toHaveCount(0, { timeout: 45_000 });
  } finally {
    await host.context().close();
    await guest.context().close();
  }
});
