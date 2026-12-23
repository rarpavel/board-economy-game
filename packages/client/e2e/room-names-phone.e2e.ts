/**
 * Scenario audit r2 group 1 H-1: on a phone the host could not read who had joined. «Новачок», «…» and «Вигнати» left
 * the guest's nick 0–6 px at 360–393 px wide, and the open «…» menu ran past the right edge. The chips now sit under the
 * nick, which keeps room for a word, and the menu opens on a line of its own inside the screen. Desktop keeps one line.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
]) {
  test(`the host reads every guest's nick ${viewport.width} px wide`, async ({ browser }) => {
    test.setTimeout(90_000);
    const contexts: BrowserContext[] = [];
    const open = async (): Promise<Page> => {
      const phone = viewport.width < 768;
      const context = await browser.newContext({ viewport, hasTouch: phone, isMobile: phone });
      contexts.push(context);
      return context.newPage();
    };
    try {
      const host = await open();
      await host.goto('/');
      await openPlay(host);
      await host.getByRole('button', { name: 'Створити кімнату' }).click();
      const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
      expect(code).toMatch(/^[A-Z0-9]{6}$/);

      // Two friends type the code.
      for (let i = 0; i < 2; i++) {
        const guest = await open();
        await guest.goto('/');
        await openPlay(guest);
        await guest.getByRole('textbox', { name: 'Код кімнати' }).fill(code);
        await guest.getByRole('button', { name: 'Зайти' }).click();
        await expect(guest.getByTestId('room-code')).toHaveText(code);
      }

      const guests = host.locator('[data-testid=seat][data-kind=member]:not([aria-current])');
      await expect(guests).toHaveCount(2);
      // Group 1 L-2: «Чекаємо друзів…» goes once a friend is in.
      await expect(host.getByTestId('room-status')).toHaveCount(0);
      for (let i = 0; i < 2; i++) {
        const row = guests.nth(i);
        await expect(row.getByRole('button', { name: 'Вигнати' })).toBeVisible();
        const nick = row.locator('.seat-nick');
        const nickBox = await nick.boundingBox();
        expect(nickBox, `guest ${i + 1} nick`).not.toBeNull();
        if (nickBox === null) continue;
        // A whole short nick («Гриць») needs about 48 px.
        expect(nickBox.width, `guest ${i + 1} nick width`).toBeGreaterThanOrEqual(48);
        // Nothing in the row lies on top of the nick.
        for (const other of [row.getByTestId('newcomer'), row.getByTestId('seat-more')]) {
          if ((await other.count()) === 0) continue;
          const box = await other.boundingBox();
          if (box === null) continue;
          const overlaps =
            box.x < nickBox.x + nickBox.width &&
            nickBox.x < box.x + box.width &&
            box.y < nickBox.y + nickBox.height &&
            nickBox.y < box.y + box.height;
          expect(overlaps, `guest ${i + 1}: ${await other.textContent()} covers the nick`).toBe(
            false,
          );
        }
        const rowBox = await row.boundingBox();
        expect((rowBox?.x ?? 0) + (rowBox?.width ?? 0)).toBeLessThanOrEqual(viewport.width);
      }

      // The «…» menu stays on the screen.
      const first = guests.first();
      await first.getByTestId('seat-more').click();
      for (const id of ['seat-report', 'seat-report-more', 'seat-block']) {
        const box = await first.getByTestId(id).boundingBox();
        expect(box, id).not.toBeNull();
        if (box === null) continue;
        expect(box.x, `${id} left`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${id} right`).toBeLessThanOrEqual(viewport.width);
      }
    } finally {
      for (const c of contexts) await c.close();
    }
  });
}
