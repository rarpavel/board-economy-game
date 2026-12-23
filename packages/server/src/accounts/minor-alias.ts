/**
 * Safety audit r3 M2 (D431): what the others see instead of a 13–17 player's nick (D191). An empty nick only ever
 * meant «13–17», so the others get a generated nick and tag of the same shape as any guest's (nick.ts, D31) instead.
 * It is drawn from a keyed hash of the player and a scope (a match, one blocker's list), so it stays the same within
 * that scope and differs between them: it neither tells a 13–17 player apart nor follows them from match to match.
 */
import { createHash, createHmac } from 'node:crypto';
import { generateNick, type NickLocale } from '../auth/nick.ts';

/** The key of the hash; main.ts derives it from the server's keys secret, so every slot and restart agree. */
export const aliasKey: { key: Buffer } = {
  key: createHash('sha256').update('rollisle:alias:dev').digest(),
};

/** A key of its own for aliases, derived from the server's keys secret (like `deviceKey`). */
export function deriveAliasKey(authSecret: string): Buffer {
  return createHash('sha256').update(`rollisle:alias:${authSecret}`).digest();
}

/** The alias's language follows the script of the real nick, as a guest's generated nick follows the language. */
export function aliasLocale(realNick: string | null | undefined): NickLocale {
  return realNick != null && /[a-z]/i.test(realNick) && !/[\u0400-\u04ff]/.test(realNick)
    ? 'en'
    : 'uk';
}

export interface Alias {
  readonly nick: string;
  readonly tag: number;
}

export function minorAlias(userId: string, scope: string, locale: NickLocale): Alias {
  let block = 0;
  let bytes = Buffer.alloc(0);
  let at = 0;
  // Uniform integer in [0, n) from the keyed stream (rejection sampling, n ≤ 2^16 here).
  const random = (n: number): number => {
    const limit = 65_536 - (65_536 % n);
    for (;;) {
      if (at + 2 > bytes.length) {
        bytes = createHmac('sha256', aliasKey.key)
          .update(`${scope}\u0000${userId}\u0000${block++}`)
          .digest();
        at = 0;
      }
      const v = bytes.readUInt16BE(at);
      at += 2;
      if (v < limit) return v % n;
    }
  };
  const nick = generateNick(locale, random);
  return { nick, tag: random(10_000) };
}
