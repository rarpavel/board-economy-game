/**
 * A match on this device behind the same face as a room's connection (spec §25 З980), so the match screen cannot tell
 * them apart. Loaded only when such a match starts: it brings the engine and the bots. The one file of the client that
 * takes `@rollisle/table` (ESLint).
 */
import {
  ActionEnvelope,
  SeatCommand,
  ServerMessage,
  type ClientIntent,
  type RoomSkinId,
} from '@rollisle/protocol';
import { DeviceTable, savedMatch, type DeviceHost, type DeviceSetup } from '@rollisle/table/device';
import { deviceRng } from '@rollisle/table/device-rng';
import { deviceStorage } from '../app/storage.ts';
import { markChallengeMatch } from '../challenges/progress.ts';
import type { MatchLink, RoomHandlers } from '../net/connection.ts';
import { DEVICE_MATCH_KEY, dropDeviceMatch } from './deviceMatch.ts';

export type { DeviceSetup };

type Send = DeviceHost['send'];

function hostOf(send: Send): DeviceHost {
  let own: string | undefined;
  return {
    rng: deviceRng,
    now: () => Date.now(),
    schedule: (fn, ms) => {
      const id = window.setTimeout(fn, ms);
      return () => window.clearTimeout(id);
    },
    newId: () => crypto.randomUUID(),
    send,
    save: (match) => {
      if (match === null) return dropDeviceMatch(own);
      own = match.matchId;
      try {
        deviceStorage().setItem(DEVICE_MATCH_KEY, JSON.stringify(match));
      } catch {
        // No room left on the device: the match goes on, only without «Продовжити» after a reload.
      }
    },
  };
}

class DeviceLink implements MatchLink {
  private readonly table: DeviceTable;
  /** How the match was set, for «Нова гра» after it. */
  readonly setup: DeviceSetup;

  constructor(table: DeviceTable, setup: DeviceSetup) {
    this.table = table;
    this.setup = setup;
  }

  get matchId(): string {
    return this.table.matchId;
  }

  sendAction(
    seatId: number,
    action: ClientIntent,
    clientActionId: string = crypto.randomUUID(),
  ): string {
    const envelope = ActionEnvelope.parse({ clientActionId, seatId, action });
    // The answer comes after this call, as a room's does: the screen notes the id first.
    queueMicrotask(() => this.table.act(envelope));
    return clientActionId;
  }

  sendSeat(cmd: SeatCommand): void {
    this.table.seat(SeatCommand.parse(cmd));
  }

  /** The table stops; what was saved stays, so the match can go on later. */
  leave(): Promise<void> {
    this.table.close();
    return Promise.resolve();
  }

  // A table with nobody else and no network has no host, reactions, rematch vote or drops.
  shortenReconnect(): void {}
  sendHost(): void {}
  tapHost(): boolean {
    return false;
  }
  sendReact(): void {}
  sendRematch(): void {}
}

function markChallenge(matchId: string, setup: DeviceSetup): void {
  if (setup.kind === 'challenge') markChallengeMatch(matchId, setup.id);
  if (setup.kind === 'daily') markChallengeMatch(matchId, setup.day);
}

/** Starts a new match on the device (the saved one gives way), or goes on with the saved one. */
export function openDeviceMatch(
  what: { readonly setup: DeviceSetup; readonly skin: RoomSkinId } | 'saved',
  handlers: Pick<RoomHandlers, 'onMessage'>,
): MatchLink & { readonly setup: DeviceSetup } {
  // Through the schema, like a room's: the screen gets its own copy of a checked message.
  const host = hostOf((msg) => handlers.onMessage(ServerMessage.parse(msg)));
  if (what !== 'saved') {
    const table = DeviceTable.start(host, what.setup, what.skin);
    markChallenge(table.matchId, what.setup);
    return new DeviceLink(table, what.setup);
  }
  try {
    const saved = savedMatch(JSON.parse(deviceStorage().getItem(DEVICE_MATCH_KEY) ?? 'null'));
    if (saved === null) throw new Error('no saved match to go on with');
    const table = DeviceTable.resume(host, saved);
    markChallenge(table.matchId, saved.setup);
    return new DeviceLink(table, saved.setup);
  } catch (e) {
    // It would fail the same way every time.
    dropDeviceMatch();
    throw e;
  }
}
