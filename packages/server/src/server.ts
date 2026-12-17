/** Game server: one Colyseus process with the match room (ADR 0006). */
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { MAX_FRAME_BYTES } from '@rollisle/protocol';
import { MatchRoom } from './match-room.ts';

/** Colyseus room name clients use in `create` and `join`. */
export const MATCH_ROOM = 'match';

export function createGameServer(): Server {
  // D83: a frame above 16 KB closes the socket at the WebSocket layer (Colyseus's default is 4 KB). The action
  // handler also rejects a decoded message whose JSON is above 16 KB (msgpack is more compact than JSON).
  // Our own SIGTERM handling saves and hands over every match (#64, recovery.ts), so Colyseus's is off.
  const server = new Server({
    transport: new WebSocketTransport({ maxPayload: MAX_FRAME_BYTES }),
    gracefullyShutdown: false,
  });
  // `join('match', { code })` finds the waiting room whose metadata holds this code (D86).
  server.define(MATCH_ROOM, MatchRoom).filterBy(['code']);
  return server;
}
