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
/** How long a released code still reads as «this room is gone», not as a guess (scenario audit r1 H-3, H-4). */
export const RECENT_CODE_MS = 60 * 60 * 1000;

export class RoomCodes {
  private readonly used = new Set<string>();
  /** Released codes and when, for `wasRecent`; pruned on each release. */
  private readonly released = new Map<string, number>();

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

  release(code: string, now: number = Date.now()): void {
    this.used.delete(code);
    for (const [c, at] of this.released) {
      if (now - at < RECENT_CODE_MS) break;
      this.released.delete(c);
    }
    // Re-inserted at the end, so the map stays in release order for the pruning above.
    this.released.delete(code);
    this.released.set(code, now);
  }

  /** The code belonged to a room of this process within the last hour (it started, expired or emptied). */
  wasRecent(code: string, now: number = Date.now()): boolean {
    const at = this.released.get(code);
    return at !== undefined && now - at < RECENT_CODE_MS;
  }

  has(code: string): boolean {
    return this.used.has(code);
  }
}
