/**
 * Scenario audit r1 group 3 M1 (E3): a drop longer than the in-place window ends in a rejoin by seat while the match
 * screen stays up. What happened meanwhile (here the host's roll) must reach the journal from `history`.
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

test('a long drop: the journal gets what happened while away', async ({ browser }) => {
  test.setTimeout(150_000);
  const host = await (await browser.newContext()).newPage();
  const guest = await (await browser.newContext()).newPage();
  try {
    const net = await relay(guest);
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Місця −' }).click();
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.goto(`/?room=${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.getByRole('button', { name: 'Старт' }).click();
    for (const p of [host, guest]) await p.locator('.role-card').first().click({ timeout: 30_000 });
    const match = guest.getByTestId('match');
    await expect(match).toHaveAttribute('data-seat', /^\d+$/, { timeout: 30_000 });
    const seat = (await match.getAttribute('data-seat')) ?? '';
    await guest.waitForTimeout(6_000);

    net.cut();
    // The host rolls while the guest is away (its turn may come after the guest's, played by the substitute).
    const roll = host.getByRole('button', { name: 'Кинути', exact: true });
    await expect(roll).toBeVisible({ timeout: 90_000 });
    await roll.click();
    const own = (await host.locator('[data-testid="player"].you .nick').textContent()) ?? '';
    const escaped = own.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let line = '';
    await expect(async () => {
      await openJournal(host);
      line =
        (await host
          .getByTestId('journal')
          .locator('li')
          .filter({ hasText: new RegExp(`^${escaped}: \\d і \\d, клітинка: `) })
          .first()
          .textContent({ timeout: 1_000 })) ?? '';
      expect(line).not.toBe('');
    }).toPass({ timeout: 20_000 });
    net.open();

    // The guest comes back to the same seat without a reload; the host's roll is in its journal.
    const guestRow = host.locator(`[data-testid=player][data-seat="${seat}"]`);
    await expect(guestRow).toHaveAttribute('data-connected', 'true', { timeout: 30_000 });
    await expect(match).toHaveAttribute('data-seat', seat);
    await expect(async () => {
      await openJournal(guest);
      await expect(
        guest.getByTestId('journal').locator('li').filter({ hasText: line }),
      ).toHaveCount(1, { timeout: 1_000 });
    }).toPass({ timeout: 20_000 });
  } finally {
    await host.context().close();
    await guest.context().close();
  }
});
