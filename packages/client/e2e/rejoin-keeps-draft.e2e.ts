/**
 * Network audit r2 N11: a rejoin after a drop keeps the match screen, so an open trade draft is still there. Same relay
 * as offline-banner.e2e.ts.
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

test('a trade draft stays open through a drop longer than the in-place reconnect (network audit r2 N11)', async ({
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
    // The roles first: no trade before the match runs.
    for (const p of [host, guest]) await p.locator('.role-card').first().click({ timeout: 30_000 });
    const match = guest.getByTestId('match');
    await expect(match).toHaveAttribute('data-seat', /^\d+$/, { timeout: 30_000 });
    const seat = (await match.getAttribute('data-seat')) ?? '';

    // On desktop «Обмін» is a tab of the side panel, with the «Обмін» button inside (redesign M4c).
    const draft = guest.getByTestId('trade-draft');
    await expect(async () => {
      await guest
        .getByRole('tab', { name: 'Обмін' })
        .click({ timeout: 1000 })
        .catch(() => undefined);
      // A draft opened by an earlier try (still sliding in) is not opened again.
      if (!(await draft.isVisible()))
        await guest.getByRole('button', { name: 'Обмін', exact: true }).click({ timeout: 1000 });
      await expect(draft).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 30_000 });
    await draft.evaluate((el) => el.setAttribute('data-n11', 'kept'));

    await guestContext.setOffline(true);
    net.cut();
    // Past the in-place reconnect (≈6 s): the app's own rejoin runs.
    await guest.waitForTimeout(12_000);
    await guestContext.setOffline(false);
    net.open();
    const guestRow = host.locator(`[data-testid=player][data-seat="${seat}"]`);
    await expect(guestRow).toHaveAttribute('data-connected', 'true', { timeout: 30_000 });
    await expect(match).toHaveAttribute('data-seat', seat);
    // The same node: the match screen was not built again.
    await expect(guest.locator('[data-testid=trade-draft][data-n11=kept]')).toBeVisible();
  } finally {
    await host.context().close();
    await guestContext.close();
  }
});
