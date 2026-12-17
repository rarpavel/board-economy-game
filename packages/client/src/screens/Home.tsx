/** Grey hub: «З друзями» = create a room or enter a code (ux-spec-v2 §3), and why the last room ended. */
import { useState, type FormEvent } from 'react';
import { MAX_ROOM_SEATS, MIN_ROOM_SEATS, ROOM_CODE_LENGTH } from '@rollisle/protocol';
import type { RoomEnd } from '../net/connection.ts';
import { normaliseCode } from '../net/connection.ts';
import { strings } from '../text/strings.ts';

const NOTICE: Record<RoomEnd, string> = {
  kicked: strings.kicked,
  expired: strings.roomClosed,
  replaced: strings.roomClosed,
  roomGone: strings.roomClosed,
  codeInvalid: strings.codeInvalid,
  roomFull: strings.roomFull,
  versionMismatch: strings.noConnection,
  network: strings.noConnection,
};

export interface HomeProps {
  readonly notice: RoomEnd | null;
  readonly busy: boolean;
  readonly onCreate: (seats: number) => void;
  readonly onJoin: (code: string) => void;
}

export function Home({ notice, busy, onCreate, onJoin }: HomeProps) {
  const [seats, setSeats] = useState(4);
  const [code, setCode] = useState('');
  const valid = normaliseCode(code);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (valid !== null && !busy) onJoin(valid);
  };

  return (
    <main className="screen home">
      <h1>{strings.withFriends}</h1>
      {notice !== null && (
        <p role="alert" className="notice" data-testid="notice">
          {NOTICE[notice]}
        </p>
      )}

      <section aria-labelledby="create-h">
        <h2 id="create-h">{strings.createRoom}</h2>
        <div className="stepper" role="group" aria-label={strings.seats}>
          <span>{strings.seats}</span>
          <button
            type="button"
            aria-label={`${strings.seats} −`}
            aria-disabled={seats <= MIN_ROOM_SEATS}
            onClick={() => setSeats((n) => Math.max(MIN_ROOM_SEATS, n - 1))}
          >
            −
          </button>
          <output aria-live="polite" data-testid="seats">
            {seats}
          </output>
          <button
            type="button"
            aria-label={`${strings.seats} +`}
            aria-disabled={seats >= MAX_ROOM_SEATS}
            onClick={() => setSeats((n) => Math.min(MAX_ROOM_SEATS, n + 1))}
          >
            +
          </button>
        </div>
        <button type="button" className="primary" disabled={busy} onClick={() => onCreate(seats)}>
          {notice === 'expired' ? strings.createNew : strings.createRoom}
        </button>
      </section>

      <section aria-labelledby="join-h">
        <h2 id="join-h">{strings.enterCode}</h2>
        <form onSubmit={submit}>
          <input
            aria-label={strings.roomCode}
            value={code}
            maxLength={ROOM_CODE_LENGTH + 2}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setCode(e.target.value)}
          />
          <button type="submit" disabled={busy || valid === null}>
            {strings.enterCode}
          </button>
        </form>
      </section>
    </main>
  );
}
