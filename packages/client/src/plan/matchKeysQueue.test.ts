// @vitest-environment jsdom
/** Round 2 H6: Enter never acts on a card waiting in the phone's slot queue. */
import { describe, expect, it } from 'vitest';
import { mainAction } from './matchKeys.ts';

describe('mainAction and the slot queue', () => {
  it('skips the primary button of a queued card', () => {
    document.body.innerHTML =
      '<div class="action-bar"><div class="rl-card buy-card" data-queued><button class="rl-cta rl-cta-md">Купити</button></div></div>';
    expect(mainAction(document)).toBeNull();
    document.querySelector('.buy-card')?.removeAttribute('data-queued');
    expect(mainAction(document)?.textContent).toBe('Купити');
  });
});
