/** Plan «Аналітика гравців» (22.12): tap events carry only screens, test ids, cells and counts. */
import { describe, expect, it } from 'vitest';
import { EVENT_PROPS } from './analytics.ts';

describe('tap events', () => {
  it('ui_tap takes a test id and refuses text or ids', () => {
    const ok = { screen: 'play', target: 'hub-play', n: 3 };
    expect(EVENT_PROPS.ui_tap.safeParse(ok).success).toBe(true);
    for (const target of ['Olya', 'olya@example.com', 'seat-7f1c9a52-3d4e', 'r-12345678', '']) {
      expect(EVENT_PROPS.ui_tap.safeParse({ ...ok, target }).success, target).toBe(false);
    }
    expect(EVENT_PROPS.ui_tap.safeParse({ ...ok, screen: 'shop' }).success).toBe(false);
    expect(EVENT_PROPS.ui_tap.safeParse({ ...ok, n: 0 }).success).toBe(false);
    expect(EVENT_PROPS.ui_tap.safeParse({ ...ok, nick: 'x' }).success).toBe(false);
  });

  it('cell_tap and screen_view', () => {
    expect(EVENT_PROPS.cell_tap.safeParse({ cell: 39, own_turn: true, n: 1 }).success).toBe(true);
    expect(EVENT_PROPS.cell_tap.safeParse({ cell: 64, own_turn: true, n: 1 }).success).toBe(false);
    expect(EVENT_PROPS.screen_view.safeParse({ screen: 'results' }).success).toBe(true);
  });
});
