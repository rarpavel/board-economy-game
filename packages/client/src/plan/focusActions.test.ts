// @vitest-environment jsdom
/** Spec §25 З41 (scenario audit r1 group 7 M6): «До дій» moves focus to the moment's action. */
import { afterEach, describe, expect, it } from 'vitest';
import { focusActions } from './matchKeys.ts';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('focusActions (spec §25 З41)', () => {
  it('goes to the main action first', () => {
    document.body.innerHTML = `
      <div class="card-slot"><div class="rl-card"><button id="card">Купити</button></div></div>
      <section class="action-bar"><button class="rl-cta rl-cta-md" id="main">Кинути</button></section>`;
    expect(focusActions(document)).toBe(true);
    expect(document.activeElement?.id).toBe('main');
  });

  it('without one, to the auction bids before the card and the dock', () => {
    document.body.innerHTML = `
      <div class="card-slot"><div class="rl-card"><button id="pass">Пас</button></div></div>
      <div class="dock-bids"><button id="bid-off" aria-disabled="true">+5</button><button id="bid">+10</button></div>
      <div data-testid="dock-slots"><button id="slot">Обмін</button></div>`;
    focusActions(document);
    expect(document.activeElement?.id).toBe('bid');
  });

  it('finds a v2 decision card in the desktop «Хід» panel', () => {
    document.body.innerHTML = `
      <div data-testid="panel-turn"><section class="rl2-card auction-card"><button id="bid">Почати з 35</button></section></div>
      <div data-testid="dock-slots"><button id="slot">Обмін</button></div>`;
    focusActions(document);
    expect(document.activeElement?.id).toBe('bid');
  });

  it('skips a card waiting in the queue and falls back to the dock', () => {
    document.body.innerHTML = `
      <div class="card-slot"><div class="rl-card" data-queued><button id="queued">Так</button></div></div>
      <div data-testid="dock-slots"><button id="slot">Обмін</button></div>`;
    focusActions(document);
    expect(document.activeElement?.id).toBe('slot');
  });

  it('does nothing with no control', () => {
    expect(focusActions(document)).toBe(false);
  });
});
