// @vitest-environment jsdom
/**
 * #91: installAudio in a real DOM: the main button sounds `sfx.ui.tap`, other buttons do not; a context that cannot be
 * created (browser limit) leaves the game silent instead of throwing from a document listener.
 */
import { describe, expect, it, vi } from 'vitest';
import { AudioEngine, installAudio } from './engine.ts';

function engine(make: () => AudioContext | null = () => null) {
  const e = new AudioEngine(make);
  const play = vi.spyOn(e, 'play');
  return { e, play };
}

describe('installAudio', () => {
  it('a click on the main button (or inside it) sounds ui.tap; other buttons stay silent', () => {
    const { e, play } = engine();
    document.body.innerHTML =
      '<button class="primary"><span id="inner">Кинути</span></button><button id="other">Інше</button>';
    const remove = installAudio(document, e);
    document.getElementById('inner')?.click();
    document.getElementById('other')?.click();
    expect(play.mock.calls).toEqual([['sfx.ui.tap']]);
    remove();
    document.querySelector('button')?.click();
    expect(play).toHaveBeenCalledTimes(1);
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
