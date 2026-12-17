import { RoomCode, ROOM_CODE_ALPHABET } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { cryptoRng } from './random.ts';
import { generateRoomCode, RoomCodes } from './room-code.ts';

describe('room code (D86)', () => {
  it('is 6 characters from the alphabet without look-alikes', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateRoomCode(cryptoRng);
      expect(RoomCode.safeParse(code).success).toBe(true);
    }
  });

  it('uses every alphabet character', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) for (const c of generateRoomCode(cryptoRng)) seen.add(c);
    expect(seen.size).toBe(ROOM_CODE_ALPHABET.length);
  });

  it('a claimed code is not handed out again until released', () => {
    let k = 0;
    // Two codes in a row are equal, then a third differs: claim must skip the taken one.
    const seq = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1];
    const codes = new RoomCodes({ int: () => seq[k++ % seq.length] ?? 0 });
    const a = codes.claim();
    const b = codes.claim();
    expect(a).not.toBe(b);
    expect(codes.has(a)).toBe(true);
    codes.release(a);
    expect(codes.has(a)).toBe(false);
  });
});
