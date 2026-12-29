import { expect, it } from 'vitest';
import { frameBytes } from './outbound.ts';

it.each([{ a: 'Rollisle' }, { a: 'Випробування' }, { a: '🎲 é' }, { a: '\ud800' }, []])(
  'frameBytes counts UTF-8 bytes as Node does: %j',
  (msg) => {
    expect(frameBytes(msg)).toBe(Buffer.byteLength(JSON.stringify(msg)));
  },
);
