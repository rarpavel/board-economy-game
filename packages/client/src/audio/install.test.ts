// @vitest-environment jsdom
/**
 * #91 and redesign G6: installAudio in a real DOM. Every control answers a tap: the main action (`.rl-cta`,
 * `Button variant="primary"`) with `sfx.ui.confirm` and a 10 ms buzz, any other button, tab, switch, segment or list option with
 * `sfx.ui.tap` and 5 ms; plain text and disabled controls stay silent. A context that cannot be created (browser
 * limit) leaves the game silent instead of throwing from a document listener.
 */
import { describe, expect, it, vi } from 'vitest';
import { AudioEngine, installAudio, tapKind } from './engine.ts';

function engine(make: () => AudioContext | null = () => null) {
  const vibrate = vi.fn();
  const e = new AudioEngine(make, vibrate);
  const play = vi.spyOn(e, 'play');
  return { e, play, vibrate };
}

describe('installAudio', () => {
  it('the main action sounds ui.confirm, other controls ui.tap, text and disabled controls nothing', () => {
    const { e, play, vibrate } = engine();
    document.body.innerHTML = `
      <button class="rl-cta rl-cta-md"><span id="inner">Кинути</span></button>
      <button class="rl-cta" id="cta">Грати</button>
      <button id="other">Інше</button>
      <div role="tab" id="tab">Журнал</div>
      <button id="off" disabled>Ні</button>
      <button id="aria-off" aria-disabled="true">Ні</button>
      <p id="text">Текст</p>`;
    const remove = installAudio(document, e);
    for (const id of ['inner', 'cta', 'other', 'tab', 'off', 'aria-off', 'text']) {
      document.getElementById(id)?.click();
    }
    expect(play.mock.calls).toEqual([
      ['sfx.ui.confirm'],
      ['sfx.ui.confirm'],
      ['sfx.ui.tap'],
      ['sfx.ui.tap'],
    ]);
    expect(vibrate.mock.calls).toEqual([[10], [10], [5], [5]]);
    remove();
    document.querySelector('button')?.click();
    expect(play).toHaveBeenCalledTimes(4);
  });

  it('a switch in its label sounds once: the label click reaches the input as the only tap', () => {
    const { e, play } = engine();
    document.body.innerHTML =
      '<label id="row"><span>Звук</span><input type="checkbox" role="switch" /></label>';
    const remove = installAudio(document, e);
    document.getElementById('row')?.click();
    expect(play.mock.calls).toEqual([['sfx.ui.tap']]);
    remove();
  });

  it('no buzz when the vibration switch is off', () => {
    const { e, vibrate } = engine();
    e.setSettings({ music: 50, effects: 80, on: true, vibration: false });
    document.body.innerHTML = '<button class="rl-cta" id="cta">Грати</button>';
    const remove = installAudio(document, e);
    document.getElementById('cta')?.click();
    expect(vibrate).not.toHaveBeenCalled();
    remove();
  });

  it('tapKind: options and segments are taps, a non-element target is nothing', () => {
    document.body.innerHTML =
      '<ul role="listbox"><li role="option" id="opt">Легкий</li></ul><label><input type="radio" id="seg" /></label>';
    expect(tapKind(document.getElementById('opt'))).toBe('tap');
    expect(tapKind(document.getElementById('seg'))).toBe('tap');
    expect(tapKind(null)).toBeNull();
    expect(tapKind(document.body)).toBeNull();
  });

  it('a context that throws on creation keeps the game silent and is retried on the next gesture', () => {
    const make = vi.fn((): AudioContext | null => {
      throw new Error('too many AudioContexts');
    });
    const { e } = engine(make);
    const remove = installAudio(document, e);
    expect(() => document.dispatchEvent(new Event('pointerdown'))).not.toThrow();
    document.dispatchEvent(new Event('keydown'));
    expect(make).toHaveBeenCalledTimes(2);
    expect(() => e.play('sfx.buy')).not.toThrow();
    expect(e.playing).toEqual([]);
    remove();
  });
});
