// @vitest-environment jsdom
/** Issue 100: `hint_shown` / `hint_action` props match texts-v1 §10 and the protocol schema. */
import { describe, expect, it } from 'vitest';
import { EVENT_PROPS, type HintMessage } from '@rollisle/protocol';
import { hintMode, hintProps } from './hintAnalytics.ts';
import type { RoomSession } from '../net/session.ts';

const hint = (h: Omit<HintMessage, 'type'>) => ({ type: 'hint', ...h }) as HintMessage;
const presence = (controls: ('human' | 'bot' | 'substitute')[]): RoomSession['presence'] =>
  ({
    type: 'presence',
    seq: 1,
    seats: controls.map((control, seat) => ({ seat, control, connected: true })),
  }) as RoomSession['presence'];

describe('hint analytics', () => {
  it('mode: first game, solo against bots, a room with people', () => {
    expect(hintMode(true, presence(['human', 'human']), 0)).toBe('first_game');
    expect(hintMode(false, presence(['human', 'bot', 'bot']), 0)).toBe('solo');
    expect(hintMode(false, presence(['human', 'bot', 'human']), 0)).toBe('room');
    expect(hintMode(false, null, 0)).toBe('room');
  });

  it('L04 carries the target and the draft; others only whether there is a button', () => {
    const p = presence(['human', 'bot', 'human']);
    const cash = hintProps(
      hint({
        concept: 'L04',
        params: { button: { kind: 'cash', target: 2, cell: 3, amount: 84 } },
      }),
      'room',
      p,
    );
    expect(cash).toEqual({
      concept: 'L04',
      has_button: true,
      mode: 'room',
      target: 'human',
      draft: 'cash',
    });
    const swap = hintProps(
      hint({ concept: 'L04', params: { button: { kind: 'swap', target: 1, cell: 3, give: 6 } } }),
      'room',
      p,
    );
    expect(swap).toMatchObject({ target: 'bot', draft: 'swap' });
    expect(hintProps(hint({ concept: 'L04', params: { button: null } }), 'solo', p)).toEqual({
      concept: 'L04',
      has_button: false,
      mode: 'solo',
    });
    expect(
      hintProps(hint({ concept: 'L06', params: { button: { cell: 8 } } }), 'solo', p).has_button,
    ).toBe(true);
    expect(
      hintProps(hint({ concept: 'L08', params: { cell: 1, amount: 35 } }), 'solo', p).has_button,
    ).toBe(true);
    const l03 = hintProps(hint({ concept: 'L03', params: { side: 'payer' } }), 'first_game', p);
    expect(l03).toEqual({ concept: 'L03', has_button: false, mode: 'first_game' });
    for (const e of [cash, swap, l03])
      expect(EVENT_PROPS.hint_shown.safeParse(e).success).toBe(true);
  });
});
