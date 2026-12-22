/**
 * Re-audit r5 u5 L2: the app's layers stack in one order (scene < HUD < sheet < modal < toast), so a toast is never
 * under a modal and a sheet never over one. The kit's overlay shots open one overlay at a time and cannot see this.
 */
import { describe, expect, it } from 'vitest';
import tokens from './tokens.json' with { type: 'json' };

const LAYERS = ['z-scene', 'z-cover', 'z-hud', 'z-sheet', 'z-modal', 'z-toast'] as const;

describe('z layers', () => {
  it('scene < cover < hud < sheet < modal < toast', () => {
    const all = Object.values(
      tokens as Record<string, { tokens?: { name: string; value: string }[] }>,
    ).flatMap((g) => g.tokens ?? []);
    const values = LAYERS.map((name) => Number(all.find((t) => t.name === name)?.value));
    expect(values.every(Number.isInteger)).toBe(true);
    for (let i = 1; i < values.length; i++)
      expect(values[i]).toBeGreaterThan(values[i - 1] ?? Infinity);
  });
});
