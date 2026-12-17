/** Game server: one Colyseus process with the match room (ADR 0006). */
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { MatchRoom } from './match-room.ts';

/** Colyseus room name clients use in `create` and `join`. */
export const MATCH_ROOM = 'match';

export function createGameServer(): Server {
  const server = new Server({ transport: new WebSocketTransport() });
  // `join('match', { code })` finds the waiting room whose metadata holds this code (D86).
  server.define(MATCH_ROOM, MatchRoom).filterBy(['code']);
  return server;
}
