import { describe, expect, it } from 'vitest';
import { cellIcon, iconSvg } from './icons.ts';

describe('board cell icons', () => {
  it('names an icon for every kind of cell, by group and by infrastructure order', () => {
    expect(cellIcon('property', 'C', 0)).toBe('c');
    expect(['rail', 'port', 'power', 'tel']).toEqual(
      [0, 1, 2, 3].map((n) => cellIcon('infra', null, n)),
    );
    for (const kind of ['start', 'event', 'tax', 'jail', 'fair', 'goToJail'] as const) {
      expect(() => iconSvg(cellIcon(kind, null, 0), 0x2a2420)).not.toThrow();
    }
  });

  it('takes the island skin’s own corner and event symbols', () => {
    expect(cellIcon('event', null, 0, 'island')).toBe('bottle');
    expect(cellIcon('start', null, 0, 'island')).toBe('pier');
    expect(cellIcon('tax', null, 0, 'island')).toBe('tax');
    expect(cellIcon('event', null, 0, 'ua')).toBe('event');
  });

  it('strokes the icon in the given colour', () => {
    expect(iconSvg('fair', 0x0a63d4)).toContain('stroke="#0a63d4"');
    expect(() => iconSvg('nope', 0)).toThrow();
  });
});
