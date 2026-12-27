// Tech-lead audit r1 L3: a few constants live in both the client and the server, which cannot import each other.
// Where one package could import the other's, the copy is gone (protocol takes the limit bounds from the engine, the
// server its invite id length from protocol, recovery its lease from the store); these stay as copies, kept equal here.
import { describe, expect, it } from 'vitest';
import { MATCH_ROOM as clientRoom } from '../../packages/client/src/net/connection.ts';
import { TRANSFER_CODE_LENGTH as clientTransfer } from '../../packages/client/src/net/sessionTransfer.ts';
import { ZAPAS_LOW_MS as clientZapasLow } from '../../packages/client/src/match/zapas.ts';
import { PUSH_KINDS as clientPushKinds } from '../../packages/client/src/push/notice.ts';
import { RESULTS_WINDOW_MS as clientResults } from '../../packages/client/src/net/rematchFind.ts';
import { MATCH_ROOM as serverRoom } from '../../packages/server/src/server.ts';
import { TRANSFER_CODE_LENGTH as serverTransfer } from '../../packages/server/src/auth/session-transfer.ts';
import { ZAPAS_LOW_MS as serverZapasLow } from '../../packages/server/src/timers.ts';
import { PUSH_KINDS as serverPushKinds } from '../../packages/server/src/db/schema.ts';
import { RESULTS_WINDOW_MS as serverResults } from '../../packages/server/src/rematch.ts';

describe('client and server copies of shared constants (tech-lead audit r1 L3)', () => {
  it('match room name', () => expect(clientRoom).toBe(serverRoom));
  it('session transfer code length', () => expect(clientTransfer).toBe(serverTransfer));
  it('«Запас» low threshold', () => expect(clientZapasLow).toBe(serverZapasLow));
  it('push kinds', () => expect(clientPushKinds).toEqual(serverPushKinds));
  it('results room window', () => expect(clientResults).toBe(serverResults));
});
