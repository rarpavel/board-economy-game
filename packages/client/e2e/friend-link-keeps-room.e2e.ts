/**
 * Postponed Low C20 (scenario audit r5 group 1 L-4, spec §25 З481): a friend's link that cannot be entered (here a
 * code with no room) no longer closes the player's own empty waiting room: the own room stays and says why.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function player(browser: Browser, contexts: BrowserContext[]): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  contexts.push(context);
  return context.newPage();
}

test('a link that fails keeps the own room', async ({ browser }) => {
  const contexts: BrowserContext[] = [];
  try {
    const roma = await player(browser, contexts);
    await roma.goto('/');
    await openPlay(roma);
    await roma.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await roma.getByTestId('room-code').textContent())?.trim() ?? '';
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    // Another valid code of the alphabet with no room behind it.
    const other = code === 'HJKMNP' ? 'HJKMNQ' : 'HJKMNP';

    await roma.goto(`/r/${other}`);
    await expect(roma.getByTestId('link-failed')).toContainText('Твоя кімната лишилась', {
      timeout: 15_000,
    });
    await expect(roma.getByTestId('room-code')).toHaveText(code);
  } finally {
    for (const c of contexts) await c.close();
  }
});
