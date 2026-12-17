/** Grey waiting room (ux-spec-v2 §6.2, D86): code with share, seats with bots for free places, host start and kick. */
import { useRef, useState } from 'react';
import type { ServerMessage } from '@rollisle/protocol';
import { seatRows } from '../net/session.ts';
import { strings } from '../text/strings.ts';

type Lobby = Extract<ServerMessage, { type: 'lobby' }>;

export interface WaitingRoomProps {
  readonly lobby: Lobby;
  readonly link: string;
  readonly onStart: () => void;
  readonly onKick: (slot: number) => void;
  readonly onLeave: () => void;
}

export function WaitingRoom({ lobby, link, onStart, onKick, onLeave }: WaitingRoomProps) {
  const amHost = lobby.host === lobby.you;
  const rows = seatRows(lobby);
  const confirm = useRef<HTMLDialogElement>(null);
  const [kickSlot, setKickSlot] = useState<number | null>(null);

  const share = async (): Promise<void> => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ url: link });
        return;
      } catch {
        // Cancelled or not allowed: fall back to copying.
      }
    }
    await navigator.clipboard?.writeText(link);
  };

  return (
    <main className="screen waiting-room">
      <section aria-labelledby="code-h">
        <h2 id="code-h">{strings.roomCode}</h2>
        <p className="room-code" data-testid="room-code" lang="en">
          {lobby.code}
        </p>
        <button type="button" onClick={() => void navigator.clipboard?.writeText(link)}>
          {strings.copy}
        </button>
        <button type="button" onClick={() => void share()}>
          {strings.share}
        </button>
      </section>

      <section aria-labelledby="seats-h">
        <h2 id="seats-h">{strings.seats}</h2>
        <ol className="seats" data-testid="seats-list">
          {rows.map((row) => (
            <li
              key={row.index}
              data-testid="seat"
              data-kind={row.member === null ? 'bot' : 'member'}
              data-host={row.isHost || undefined}
              aria-current={row.isYou || undefined}
            >
              <span>{row.member === null ? strings.bot : `${row.index + 1}`}</span>
              {row.member !== null && !row.member.connected && (
                <span className="dropped"> · {strings.reconnecting}</span>
              )}
              {amHost && row.member !== null && !row.isYou && (
                <button
                  type="button"
                  onClick={() => {
                    setKickSlot(row.member?.slot ?? null);
                    confirm.current?.showModal();
                  }}
                >
                  {strings.kick}
                </button>
              )}
            </li>
          ))}
        </ol>
      </section>

      <div className="actions">
        {amHost && (
          <button type="button" className="primary" onClick={onStart}>
            {strings.start}
          </button>
        )}
        <button type="button" onClick={onLeave}>
          {strings.leave}
        </button>
      </div>

      <dialog ref={confirm} aria-label={strings.kick} onClose={() => setKickSlot(null)}>
        <button
          type="button"
          data-testid="kick-confirm"
          onClick={() => {
            if (kickSlot !== null) onKick(kickSlot);
            confirm.current?.close();
          }}
        >
          {strings.kick}
        </button>
        <button type="button" onClick={() => confirm.current?.close()}>
          {strings.back}
        </button>
      </dialog>
    </main>
  );
}
