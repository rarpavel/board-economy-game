/** Spec §25 З710: what a soundtrack rendered is kept for the field that plays, not for every field tried. */
import { describe, expect, it } from 'vitest';
import { loadScore } from './score/index.ts';
import { Soundtrack } from './soundtrack.ts';

/** A context whose nodes and params take any call; it counts the buffers made. */
function context(): { readonly ctx: BaseAudioContext; readonly made: () => number } {
  let made = 0;
  const node: unknown = new Proxy(() => undefined, {
    get: (_t, key) => (key === 'value' ? 0 : node),
    set: () => true,
    apply: () => node,
  });
  const ctx = new Proxy(
    { currentTime: 0, sampleRate: 8000 },
    {
      get: (t, key) => {
        if (key === 'createBuffer')
          return (_c: number, length: number, rate: number) => {
            made += 1;
            return { duration: length / rate, copyToChannel: () => undefined };
          };
        return Reflect.get(t, key) ?? node;
      },
    },
  );
  return { ctx: ctx as unknown as BaseAudioContext, made: () => made };
}

describe('rendered sounds (З710)', () => {
  it('the same field goes on without rendering again; another one lets the first go', async () => {
    const [ua, space] = [await loadScore('skin.ua'), await loadScore('skin.space')];
    const { ctx, made } = context();
    const out = ctx.destination as unknown as AudioNode;
    const play = (score: typeof ua): number => {
      const before = made();
      new Soundtrack(ctx, out, score);
      return made() - before;
    };
    play(ua);
    expect(play(ua)).toBe(0);
    expect(play(space)).toBeGreaterThan(0);
    expect(play(ua)).toBeGreaterThan(0);
  });
});
