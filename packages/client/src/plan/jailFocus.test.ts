// @vitest-environment jsdom
/**
 * Scenario audit r3 group 7 L-2: in jail «Твій хід» puts free focus on the jail card's name, so «Сплатити» before the
 * roll is the next Tab stop rather than one step back; Enter there still rolls, as it did on the button.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { focusMainOnTurn, onMatchKey } from './matchKeys.ts';

let rolled = 0;
beforeEach(() => {
  document.body.innerHTML = `
    <section class="action-bar">
      <section class="rl2-card rl-card" data-testid="jail-card">
        <div class="rib"><h3><span tabindex="-1">Карантин</span></h3></div>
        <div class="card-actions jail-actions">
          <button type="button" class="chip">Сплатити 40</button>
          <button type="button" class="rl-cta rl-cta-md">Кинути на дубль</button>
        </div>
      </section>
    </section>`;
  rolled = 0;
  document.querySelector('.rl-cta-md')?.addEventListener('click', () => rolled++);
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('jail at «Твій хід» (scenario r3 g7 L-2)', () => {
  it('free focus goes to the card name, Enter there rolls', () => {
    expect(focusMainOnTurn(document)).toBe(true);
    const at = document.activeElement as HTMLElement;
    expect(at.textContent).toBe('Карантин');
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    Object.defineProperty(e, 'target', { value: at });
    expect(onMatchKey(e, document, { shortcuts: true })).toBe(true);
    expect(rolled).toBe(1);
  });
});
