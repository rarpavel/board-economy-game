/**
 * Grey match screen: the PixiJS board and the player panel. Public marks (owners, levels, mortgages) and the panel
 * follow the server state at once; tokens follow the event queue (#50), which plays domain events within a time
 * budget and never holds the server or the buttons back (Z23).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Application } from 'pixi.js';
import type { ClientIntent, WireEvent } from '@rollisle/protocol';
import { BoardCanvas } from '../board/BoardCanvas.tsx';
import { BoardView } from '../board/boardView.ts';
import { jailCell, playerOfSeat, tokenPositions, type State } from '../board/model.ts';
import { EventQueue, type PlayedEvent } from '../events/eventQueue.ts';
import { ActionBar } from '../match/ActionBar.tsx';
import { PlayerPanel } from '../match/PlayerPanel.tsx';
import type { RoomSession } from '../net/session.ts';

/** Feed of `events` messages from the room connection. */
export type EventFeed = (
  listener: (seq: number, events: readonly WireEvent[]) => void,
) => () => void;

export interface MatchScreenProps {
  readonly session: RoomSession;
  readonly feed: EventFeed;
  readonly send: (action: ClientIntent) => void;
}

export function MatchScreen({ session, feed, send }: MatchScreenProps) {
  const [view, setView] = useState<BoardView | null>(null);
  const config = session.welcome?.config ?? null;
  const state = session.state;
  /** Latest server state, read by queue callbacks. */
  const latest = useRef<State | null>(state);
  latest.current = state;
  /** Where the board shows each token while the queue plays. */
  const positions = useRef(new Map<number, number>());

  const onReady = useCallback(
    (app: Application) => {
      if (config !== null) setView(new BoardView(app, config));
    },
    [config],
  );
  useEffect(() => () => view?.destroy(), [view]);

  const queue = useRef<EventQueue | null>(null);
  useEffect(() => {
    if (view === null || config === null) return;
    const settle = (): void => {
      const s = latest.current;
      if (s === null) return;
      positions.current = tokenPositions(s);
      view.placeTokens(positions.current);
    };
    const play = ({ event: e, durationMs }: PlayedEvent): void => {
      if (e.type === 'MOVED') {
        const player = playerOfSeat(e.payload.seat);
        positions.current.set(player, e.payload.to);
        view.hop(player, e.payload.from, e.payload.to, durationMs);
      } else if (e.type === 'JAILED') {
        positions.current.set(playerOfSeat(e.payload.seat), jailCell(config));
        view.placeTokens(positions.current);
      }
    };
    const q = new EventQueue({ onPlay: play, onJump: settle, onIdle: settle });
    queue.current = q;
    settle();
    const unsubscribe = feed((seq, events) => q.push(seq, events));
    let frame = 0;
    const loop = (now: number): void => {
      q.update(now);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
      queue.current = null;
    };
  }, [view, config, feed]);

  // A welcome comes with a full state (join, rejoin, server restore): queued events of before are stale.
  useEffect(() => {
    queue.current?.reset();
  }, [session.welcome]);

  useEffect(() => {
    if (view === null || state === null) return;
    view.render(state);
    // With nothing queued (join, rejoin, a state without events) tokens follow the state directly.
    if (queue.current === null || queue.current.isIdle) {
      positions.current = tokenPositions(state);
      view.placeTokens(positions.current);
    }
  }, [view, state]);

  return (
    <main className="screen match">
      {state !== null && <PlayerPanel state={state} you={session.welcome?.seat ?? null} />}
      <BoardCanvas onReady={onReady} />
      <ActionBar session={session} send={send} />
      <p
        className="debug"
        data-testid="match"
        data-seat={session.welcome?.seat ?? 'spectator'}
        data-seq={state?.seq ?? ''}
        aria-hidden="true"
      />
    </main>
  );
}
