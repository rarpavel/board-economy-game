/**
 * Scenario audit r2 group 4 H-2: on a 360×640 phone the card of another person's chip had «Додати в друзі»,
 * «Заблокувати» and «Поскаржитися», but its nick was 0 px high: the column card is taller than its max-height and the
 * nick (overflow: hidden) shrank first. The card now scrolls and the nick keeps its line.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

const SMALL = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true } as const;

test('a person’s card names them on a 360×640 phone', async ({ browser }) => {
  test.setTimeout(120_000);
  const contexts: BrowserContext[] = [];
  const open = async (): Promise<Page> => {
    const context = await browser.newContext(SMALL);
    contexts.push(context);
    return context.newPage();
  };
  try {
    const host = await open();
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    const people = [host];
    for (let i = 0; i < 2; i++) {
      const guest = await open();
      await guest.goto('/');
      await openPlay(guest);
      await guest.getByRole('textbox', { name: 'Код кімнати' }).fill(code);
      await guest.getByRole('button', { name: 'Зайти' }).click();
      await expect(guest.getByTestId('room-code')).toHaveText(code);
      people.push(guest);
    }
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(3);
    await host.getByRole('button', { name: 'Старт' }).click();
    // Nightly 26.12: under load the role timer ran out before the third pick; the room then picks and the cards go
    // away under the click. Any role does here, but the offer must be over (as in auction.e2e.ts).
    for (const p of people)
      await p
        .locator('.role-card')
        .first()
        .click({ timeout: 20_000 })
        .catch(() => expect(p.locator('.role-card')).toHaveCount(0));
    const match = host.getByTestId('match');
    await expect(match).toHaveAttribute('data-seat', /^\d+$/, { timeout: 20_000 });
    const mine = Number(await match.getAttribute('data-seat'));

    const chips = host.getByTestId('players').getByTestId('player');
    await expect(chips).toHaveCount(4);
    let checked = 0;
    for (let i = 0; i < 4; i++) {
      const chip = chips.nth(i);
      if (i === mine) continue;
      await chip.locator('.avatar-menu').click();
      const card = chip.getByTestId('player-more');
      await expect(card).toBeVisible();
      // Only another person's card carries «Поскаржитися»: the tall one.
      if ((await card.getByRole('button', { name: /Поскаржитися/ }).count()) > 0) {
        const nick = card.locator('.nick');
        await expect(nick).toBeVisible();
        const box = await nick.boundingBox();
        expect(box?.height ?? 0, `chip ${i + 1} nick height`).toBeGreaterThanOrEqual(16);
        expect((await nick.textContent())?.trim() ?? '').not.toBe('');
        checked += 1;
      }
      await host.keyboard.press('Escape');
      await expect(chip).not.toHaveAttribute('data-open', 'true');
    }
    expect(checked).toBe(2);
  } finally {
    for (const c of contexts) await c.close();
  }
});
