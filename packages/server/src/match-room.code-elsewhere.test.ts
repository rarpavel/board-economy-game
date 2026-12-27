/**
 * Network audit r3 M2: during a rollout a code join reaches the new slot while the match of that code plays on the
 * old one. The new slot asks (`startedElsewhere`) and answers «Партія вже йде» (409), not «Цієї кімнати вже немає».
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 11_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const ELSEWHERE = 'QWERTY';

let server: Server;
let auth: GameAuth;
const asked: string[] = [];

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  server = createGameServer({
    auth,
    startedElsewhere: (code) => {
      asked.push(code);
      return Promise.resolve(code === ELSEWHERE);
    },
  });
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.auth = null;
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

async function refusal(code: string): Promise<unknown> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const c = new Client(ENDPOINT);
  c.auth.token = ((await res.json()) as { token: string }).token;
  try {
    await c.join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code });
  } catch (e) {
    return (e as { code?: unknown }).code;
  }
  throw new Error('the join was let in');
}

it('a code of a match on the other slot says the match started; another code stays a miss', async () => {
  expect(await refusal(ELSEWHERE)).toBe(409);
  expect(await refusal('ZXCVBN')).not.toBe(409);
  expect(asked).toContain(ELSEWHERE);
});
