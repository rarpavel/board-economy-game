/**
 * Grey match screen: the PixiJS board and the player panel. The board shows the newest server state at once and
 * animates moved tokens on top (#49); game flows come in #51–#56.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Application } from 'pixi.js';
import { BoardCanvas } from '../board/BoardCanvas.tsx';
import { BoardView } from '../board/boardView.ts';
import { moves, type State } from '../board/model.ts';
import { PlayerPanel } from '../match/PlayerPanel.tsx';
import type { RoomSession } from '../net/session.ts';

export function MatchScreen({ session }: { session: RoomSession }) {
  const [view, setView] = useState<BoardView | null>(null);
  const shown = useRef<State | null>(null);
  const config = session.welcome?.config ?? null;

  const onReady = useCallback(
    (app: Application) => {
      if (config !== null) setView(new BoardView(app, config));
    },
    [config],
  );
  useEffect(() => () => view?.destroy(), [view]);

  const state = session.state;
  useEffect(() => {
    if (view === null || state === null) return;
    const prev = shown.current;
    view.render(state);
    for (const m of moves(prev, state)) view.hop(m.player, m.from, m.to);
    shown.current = state;
  }, [view, state]);

  return (
    <main className="screen match">
      {state !== null && <PlayerPanel state={state} you={session.welcome?.seat ?? null} />}
      <BoardCanvas onReady={onReady} />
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
