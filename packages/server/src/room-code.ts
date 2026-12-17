/** 6-character room codes without look-alikes (spec v9 §12, D86). */
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@rollisle/protocol';
import type { Rng } from '@rollisle/bots';

export function generateRoomCode(rng: Rng): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[rng.int(ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Codes of waiting rooms in this process. One machine at launch (ADR 0006); with a second machine the code moves to
 * the shared presence store together with the Redis driver.
 */
export class RoomCodes {
  private readonly used = new Set<string>();

  private readonly rng: Rng;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  /** A code no waiting room in this process holds. */
  claim(): string {
    for (;;) {
      const code = generateRoomCode(this.rng);
      if (!this.used.has(code)) {
        this.used.add(code);
        return code;
      }
    }
  }

  release(code: string): void {
    this.used.delete(code);
  }

  has(code: string): boolean {
    return this.used.has(code);
  }
}
