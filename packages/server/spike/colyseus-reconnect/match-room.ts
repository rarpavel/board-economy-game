// Spike #9: a match room whose whole state lives in a file, so a fresh process can rebuild it.
// Not production code: no engine, no journal table, no projection. See README.md.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CloseCode, Room, ServerError, type Client } from '@colyseus/core';
import { z } from 'zod';

export const SEATS = 2;

export interface MatchSnapshot {
  matchId: string;
  seq: number;
  /** Integer per seat; the "game" is adding to your own counter. */
  counters: number[];
  /** sha256 of each seat's token; the token itself only ever leaves the server once. */
  seatTokenHashes: (string | null)[];
}

export interface CreateOptions {
  matchId: string;
}

export interface JoinOptions {
  /** Present on rejoin: the token the client got on its first join. */
  seatToken?: string;
}

export const snapshotDir = (): string =>
  process.env['SNAPSHOT_DIR'] ?? join(tmpdir(), 'rollisle-spike-snapshots');

const snapshotPath = (matchId: string): string => join(snapshotDir(), `${matchId}.json`);

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

const MATCH_ID = /^[a-z0-9-]{1,64}$/;

export function readSnapshot(matchId: string): MatchSnapshot | null {
  const path = snapshotPath(matchId);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as MatchSnapshot;
}

/** Write to a temp file and rename: a kill -9 mid-write leaves the previous snapshot intact. */
function writeSnapshot(snapshot: MatchSnapshot): void {
  mkdirSync(snapshotDir(), { recursive: true });
  const path = snapshotPath(snapshot.matchId);
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(snapshot), { flush: true });
  renameSync(tmp, path);
}

const AddMessage = z.strictObject({ amount: z.int().min(1).max(1000) });

export class MatchRoom extends Room {
  // One spare socket per seat: a rejoin must get in while the old half-open socket is still
  // counted, then claimSeat kicks the old one. Seat limits are enforced in onJoin, not here.
  override maxClients = SEATS * 2;
  // The match outlives its sockets: without this the room disposes when the last client drops.
  override autoDispose = false;

  private snapshot!: MatchSnapshot;
  private readonly seatBySession = new Map<string, number>();

  override onCreate(options: CreateOptions): void {
    if (typeof options.matchId !== 'string' || !MATCH_ID.test(options.matchId)) {
      throw new ServerError(400, 'invalid matchId');
    }
    // roomId = matchId, so clients can find the match again with joinById after a restart.
    this.roomId = options.matchId;
    this.snapshot = readSnapshot(options.matchId) ?? {
      matchId: options.matchId,
      seq: 0,
      counters: Array.from({ length: SEATS }, () => 0),
      seatTokenHashes: Array.from({ length: SEATS }, () => null),
    };
    writeSnapshot(this.snapshot);

    // Validate inside the handler, not with onMessage(type, schema, handler): Colyseus 0.18 closes
    // the socket on a schema failure, and AGENTS.md wants a rejected action instead.
    this.onMessage('add', (client: Client, raw: unknown) => {
      const parsed = AddMessage.safeParse(raw);
      const seat = this.seatBySession.get(client.sessionId);
      if (seat === undefined || !parsed.success) {
        client.send('rejected', { reason: 'invalid' });
        return;
      }
      const counters = [...this.snapshot.counters];
      counters[seat] = (counters[seat] ?? 0) + parsed.data.amount;
      this.snapshot = { ...this.snapshot, seq: this.snapshot.seq + 1, counters };
      // Persist before anyone sees the new state: an acknowledged action survives kill -9.
      writeSnapshot(this.snapshot);
      this.broadcast('state', this.publicState());
    });
  }

  override onJoin(client: Client, options?: JoinOptions): void {
    const seat = this.claimSeat(options?.seatToken);
    this.seatBySession.set(client.sessionId, seat.index);
    if (seat.newToken !== undefined)
      client.send('seat', { seat: seat.index, seatToken: seat.newToken });
    client.send('state', this.publicState());
  }

  override onLeave(client: Client): void {
    // The seat stays reserved in the snapshot; only the socket binding goes.
    this.seatBySession.delete(client.sessionId);
  }

  private claimSeat(seatToken: string | undefined): { index: number; newToken?: string } {
    if (seatToken !== undefined) {
      const index = this.snapshot.seatTokenHashes.indexOf(hashToken(seatToken));
      if (index === -1) throw new ServerError(403, 'unknown seat token');
      for (const [sessionId, seat] of this.seatBySession) {
        if (seat !== index) continue;
        // Newest connection wins: drop the old socket's binding and close it.
        this.seatBySession.delete(sessionId);
        this.clients.getById(sessionId)?.leave(CloseCode.CONSENTED);
      }
      return { index };
    }
    const index = this.snapshot.seatTokenHashes.indexOf(null);
    if (index === -1) throw new ServerError(403, 'match is full');
    const newToken = randomBytes(32).toString('base64url');
    const seatTokenHashes = [...this.snapshot.seatTokenHashes];
    seatTokenHashes[index] = hashToken(newToken);
    this.snapshot = { ...this.snapshot, seatTokenHashes };
    writeSnapshot(this.snapshot);
    return { index, newToken };
  }

  private publicState(): { matchId: string; seq: number; counters: number[] } {
    const { matchId, seq, counters } = this.snapshot;
    return { matchId, seq, counters };
  }
}
