// Spike #9: a Colyseus server that rebuilds every match found on disk before it accepts clients.
import { readdirSync } from 'node:fs';
import { Server, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { MatchRoom, snapshotDir } from './match-room.ts';

const port = Number(process.env['PORT'] ?? 2567);

const server = new Server({ transport: new WebSocketTransport() });
server.define('match', MatchRoom);
await server.listen(port);

let restored = 0;
for (const file of safeReaddir(snapshotDir())) {
  if (!file.endsWith('.json')) continue;
  await matchMaker.createRoom('match', { matchId: file.slice(0, -'.json'.length) });
  restored++;
}
// run.ts waits for this line before it lets clients in.
console.log(`READY pid=${process.pid} port=${port} restored=${restored}`);

function safeReaddir(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}
