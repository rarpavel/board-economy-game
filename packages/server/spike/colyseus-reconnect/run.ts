// Spike #9: start server, connect 2 clients, kill -9, restart, both rejoin and see the same state.
// Usage: pnpm --filter @rollisle/server spike:reconnect   (exit code 0 = yes, 1 = no)
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, type Room } from '@colyseus/sdk';

interface PublicState {
  matchId: string;
  seq: number;
  counters: number[];
}

interface Player {
  room: Room;
  seat: number;
  seatToken: string;
  reconnectionToken: string;
  state: PublicState;
}

const PORT = 25670 + (process.pid % 100);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const MATCH_ID = 'spike-match-1';
const snapshotDir = mkdtempSync(join(tmpdir(), 'rollisle-spike-'));
const serverEntry = fileURLToPath(new URL('./server.ts', import.meta.url));

const results: string[] = [];
let server: ChildProcess | undefined;

try {
  server = await startServer();
  const a0 = await firstJoin('create');
  const b = await firstJoin('joinById');
  await add(a0, 3);
  await add(b, 5);

  // Zod schema on the message: a non-integer amount is rejected, the socket and room keep working.
  const rejected = new Promise<void>((r) => a0.room.onMessage('rejected', () => r()));
  a0.room.send('add', { amount: 1.5 });
  await rejected;
  await add(a0, 7);
  check('invalid message rejected by Zod schema, next action is seq 3', a0.state.seq === 3);

  // Same seat from a second socket while the first is still open (mobile network switch).
  const oldSocketClosed = new Promise<void>((r) => a0.room.onLeave.once(() => r()));
  a0.room.reconnection.enabled = false;
  const a = await rejoin(a0);
  await oldSocketClosed;
  check('newest connection wins: rejoin with open old socket gets the seat', a.seat === a0.seat);

  const before = await settled(a, 3);
  check('before kill: both clients see seq 3', before.seq === 3 && sameState(before, b.state));

  // Native Colyseus reconnection must see the drop; auto-reconnect would race the restart.
  for (const p of [a, b]) p.room.reconnection.enabled = false;
  const dropped = Promise.all(
    [a, b].map((p) => new Promise<void>((r) => p.room.onLeave.once(() => r()))),
  );
  server.kill('SIGKILL');
  await dropped;
  check('kill -9: both clients lost the socket', true);

  server = await startServer();

  // 1. Native path: client.reconnect(reconnectionToken). Expected to fail after kill -9.
  const native = await new Client(ENDPOINT)
    .reconnect(a.reconnectionToken)
    .then((room) => ({ ok: true as const, room }))
    .catch((e: unknown) => ({ ok: false as const, error: String(e) }));
  if (native.ok) await native.room.leave();
  results.push(
    `INFO native client.reconnect(token) after kill -9: ${native.ok ? 'works' : `fails (${native.error})`}`,
  );

  // 2. Our path: joinById(matchId, { seatToken }) against the room rebuilt from the snapshot.
  const a2 = await rejoin(a);

  // A seat is free in the room count (B not back yet), so only our seat check can refuse this.
  const forged = await new Client(ENDPOINT)
    .joinById(MATCH_ID, { seatToken: 'forged' })
    .then(() => 'joined')
    .catch((e: unknown) => String(e));
  check('forged seat token is refused by the seat check', forged.includes('unknown seat token'));

  const b2 = await rejoin(b);
  check('after restart: seat A kept', a2.seat === a.seat);
  check('after restart: seat B kept', b2.seat === b.seat);
  check(
    'after restart: both see the pre-kill state',
    sameState(a2.state, before) && sameState(b2.state, before),
  );

  await add(b2, 11);
  const after = await settled(a2, 4);
  check(
    'after restart: play continues, seq 4 seen by both',
    after.seq === 4 && sameState(after, b2.state),
  );

  for (const p of [a2, b2]) await p.room.leave();
} catch (e) {
  results.push(`FAIL unexpected error: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
} finally {
  server?.kill('SIGKILL');
  rmSync(snapshotDir, { recursive: true, force: true });
}

console.log(results.join('\n'));
const failed = results.some((line) => line.startsWith('FAIL'));
console.log(failed ? 'RESULT: no' : 'RESULT: yes');
process.exit(failed ? 1 : 0);

function check(name: string, ok: boolean): void {
  results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
}

function sameState(x: PublicState, y: PublicState): boolean {
  return JSON.stringify(x) === JSON.stringify(y);
}

function startServer(): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [serverEntry], {
      env: { ...process.env, PORT: String(PORT), SNAPSHOT_DIR: snapshotDir },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const timer = setTimeout(() => reject(new Error('server did not start in 10 s')), 10_000);
    child.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      if (text.includes('READY')) {
        clearTimeout(timer);
        results.push(
          `INFO ${text
            .trim()
            .split('\n')
            .find((l) => l.includes('READY'))}`,
        );
        resolve(child);
      }
    });
    child.once('exit', (code) => reject(new Error(`server exited early with ${code}`)));
  });
}

function track(room: Room): {
  state: () => PublicState | undefined;
  seat: Promise<{ seat: number; seatToken: string }>;
} {
  let state: PublicState | undefined;
  room.onMessage('state', (s: PublicState) => {
    state = s;
  });
  room.onMessage('rejected', () => undefined);
  const seat = new Promise<{ seat: number; seatToken: string }>((r) => room.onMessage('seat', r));
  return { state: () => state, seat };
}

async function firstJoin(how: 'create' | 'joinById'): Promise<Player> {
  const client = new Client(ENDPOINT);
  const room =
    how === 'create'
      ? await client.create('match', { matchId: MATCH_ID })
      : await client.joinById(MATCH_ID);
  const t = track(room);
  const { seat, seatToken } = await t.seat;
  const player: Player = {
    room,
    seat,
    seatToken,
    reconnectionToken: room.reconnectionToken,
    state: await waitState(t.state, 0),
  };
  room.onMessage('state', (s: PublicState) => {
    player.state = s;
  });
  return player;
}

async function rejoin(p: Player): Promise<Player> {
  const room = await new Client(ENDPOINT).joinById(MATCH_ID, { seatToken: p.seatToken });
  const t = track(room);
  const player: Player = {
    ...p,
    room,
    reconnectionToken: room.reconnectionToken,
    state: await waitState(t.state, 0),
  };
  room.onMessage('state', (s: PublicState) => {
    player.state = s;
  });
  return player;
}

async function add(p: Player, amount: number): Promise<void> {
  const seq = p.state.seq;
  p.room.send('add', { amount });
  await settled(p, seq + 1);
}

async function settled(p: Player, seq: number): Promise<PublicState> {
  return waitState(() => p.state, seq);
}

async function waitState(get: () => PublicState | undefined, minSeq: number): Promise<PublicState> {
  for (let i = 0; i < 200; i++) {
    const s = get();
    if (s !== undefined && s.seq >= minSeq) return s;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`state with seq >= ${minSeq} did not arrive`);
}
