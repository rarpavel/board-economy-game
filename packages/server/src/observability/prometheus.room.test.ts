/** Metrics from a live room (#74 acceptance): after a solo match with bots the scrape shows the action, the room and the end. */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MatchRoom } from '../match-room.ts';
import { createGameServer, MATCH_ROOM } from '../server.ts';
import { createExporter } from './prometheus.ts';

type Msg = ServerMessage;
const PORT = 31_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const MIN = 60_000;

let server: Server;
beforeAll(async () => {
  server = createGameServer();
  await server.listen(PORT);
});
afterAll(async () => {
  MatchRoom.now = () => Date.now();
  await server.gracefullyShutdown(false);
});

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

function sample(text: string, series: string): number {
  const line = text.split('\n').find((l) => l.startsWith(`${series} `));
  return line === undefined ? 0 : Number(line.slice(series.length + 1));
}

describe('metrics of a live room (#74)', () => {
  it('a picked role is an accepted action; the room is playing; a solo pause past 30 min ends it as no_humans', async () => {
    const exporter = createExporter(
      () => [...MatchRoom.live].map((r) => ({ phase: r.phase, clients: r.clients.length })),
      false,
    );
    const scrape = (): Promise<string> => exporter.registry.metrics();
    const before = await scrape();
    const inbox: Msg[] = [];
    const room: Room = await new Client(ENDPOINT).create(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      seats: 2,
    });
    room.reconnection.enabled = false;
    for (const t of ['lobby', 'welcome', 'state', 'accepted', 'notice'])
      room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
    const last = <T extends Msg['type']>(type: T): Extract<Msg, { type: T }> | undefined =>
      inbox.findLast((m) => m.type === type) as Extract<Msg, { type: T }> | undefined;
    await until(() => last('lobby'), 'lobby');
    expect(sample(await scrape(), 'rooms_active{phase="waiting"}')).toBeGreaterThanOrEqual(1);

    room.send('host', { type: 'start' });
    const seat = (await until(() => last('welcome'), 'welcome')).seat;
    const st = (await until(() => last('state'), 'state')).state;
    const role = seat === null ? undefined : st.rolePick?.offers[seat]?.[0];
    if (seat === null || role === undefined) throw new Error('no seat');
    room.send('action', {
      clientActionId: '6f1c2a7e-0000-4000-8000-000000000074',
      seatId: seat,
      action: { type: 'PICK_ROLE', role },
    });
    await until(() => last('accepted'), 'accepted');
    const playing = await scrape();
    expect(sample(playing, 'action_latency_seconds_count')).toBe(
      sample(before, 'action_latency_seconds_count') + 1,
    );
    expect(sample(playing, 'rooms_active{phase="playing"}')).toBe(1);
    expect(sample(playing, 'matches_active')).toBe(1);
    expect(sample(playing, 'clients_connected')).toBeGreaterThanOrEqual(1);

    // Background past 30 min: the room ends the match (D157), and time runs on for the role-pick timers.
    const live = matchMaker.getLocalRoomById(room.roomId);
    if (live === undefined) throw new Error('room not in this process');
    let offset = 0;
    const clock = live.clock as unknown as { now: () => number };
    const clockNow = clock.now.bind(clock);
    clock.now = () => clockNow() + offset;
    MatchRoom.now = () => Date.now() + offset;
    room.send('seat', { type: 'presence', state: 'background' });
    await until(
      () =>
        inbox.some((m) => m.type === 'notice' && m.notice.kind === 'soloPause') ? true : undefined,
      'paused',
    );
    offset += 31 * MIN;
    await new Promise((r) => setTimeout(r, 200));
    offset += 30_000;
    await until(() => (last('state')?.state.status === 'finished' ? true : undefined), 'finished');
    const ended = await scrape();
    expect(sample(ended, 'matches_finished_total{how="no_humans"}')).toBe(
      sample(before, 'matches_finished_total{how="no_humans"}') + 1,
    );
    expect(sample(ended, 'rooms_active{phase="finished"}')).toBe(1);
    await room.leave();
    exporter.close();
  });
});
