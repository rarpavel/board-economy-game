/**
 * Spec §25 З930: the connection of a friend who watches a match. It only listens, and the seat this
 * tab holds (net/connection.ts) is not touched. A lost connection is joined anew by the screen, so the room checks each
 * time whether this person may still watch.
 */
import {
  PROTOCOL_VERSION,
  REPLACED_CLOSE_CODE,
  ServerMessage,
  WATCH_ENDED_CLOSE_CODE,
} from '@rollisle/protocol';
import { MESSAGE_TYPES, roomClient } from './connection.ts';
import { watchSilence } from './silence.ts';

/** `refused`: they may not watch, whatever the reason; `ended`: the room closed the watching. */
export type WatchEnd = 'ended' | 'replaced' | 'refused' | 'network';

export interface WatchHandlers {
  readonly onMessage: (msg: ServerMessage) => void;
  readonly onEnd: (end: WatchEnd) => void;
}

export interface WatchLink {
  readonly leave: () => void;
}

export type OpenWatch = (
  matchId: string,
  h: WatchHandlers,
  token: string | null,
) => Promise<WatchLink>;

/** Why the room did not let them in: only a server that did not answer, or could not say, is worth another try. */
export function watchFailure(e: unknown): WatchEnd {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === 'number' && ((code >= 400 && code < 500) || (code >= 520 && code < 530))
    ? 'refused'
    : 'network';
}

export function watchClosed(code: number): WatchEnd {
  if (code === WATCH_ENDED_CLOSE_CODE) return 'ended';
  return code === REPLACED_CLOSE_CODE ? 'replaced' : 'network';
}

export async function openWatch(
  endpoint: string,
  matchId: string,
  h: WatchHandlers,
  token: string | null,
): Promise<WatchLink> {
  const client = await roomClient(endpoint, token);
  const room = await client.joinById(matchId, {
    protocolVersion: PROTOCOL_VERSION,
    matchId,
    spectate: true,
  });
  room.reconnection.enabled = false;
  let over = false;
  const end = (why: WatchEnd): void => {
    if (over) return;
    over = true;
    silence.stop();
    h.onEnd(why);
  };
  const silence = watchSilence({
    isOpen: () => room.connection?.isOpen === true,
    ping: (answered) => room.ping(() => answered()),
    drop: () => {
      end('network');
      void room.leave(false);
    },
  });
  for (const type of Object.keys(MESSAGE_TYPES)) {
    room.onMessage(type, (raw: unknown) => {
      silence.heard();
      if (over) return;
      const parsed = ServerMessage.safeParse(raw);
      if (parsed.success) h.onMessage(parsed.data);
      else console.warn(`dropped a malformed ${type} message`, parsed.error.issues);
    });
  }
  room.onDrop(() => end('network'));
  room.onLeave((code: number) => end(watchClosed(code)));
  return {
    leave: () => {
      over = true;
      silence.stop();
      void room.leave(true);
    },
  };
}
