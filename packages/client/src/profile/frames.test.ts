/** Issue 112 decision 6: every frame of the catalogue has its own placeholder ring in the stylesheet. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COSMETICS } from '@rollisle/skins';
import { describe, expect, it } from 'vitest';

const CSS = readFileSync(fileURLToPath(new URL('../app/app.css', import.meta.url)), 'utf8');

describe('frame rings', () => {
  it('a rule per catalogue frame, and no two frames look the same', () => {
    const frames = COSMETICS.filter((i) => i.class === 'frame');
    expect(frames.length).toBeGreaterThanOrEqual(12);
    const looks = frames.map((f) => {
      const rule = new RegExp(`\\.frame-ring\\[data-frame='${f.id}'\\] \\{([^}]*)\\}`).exec(CSS);
      expect(rule, f.id).not.toBeNull();
      return /outline:([^;]*);/.exec(rule?.[1] ?? '')?.[1]?.trim();
    });
    expect(new Set(looks).size).toBe(frames.length);
  });
});
