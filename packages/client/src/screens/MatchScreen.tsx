/**
 * Grey match screen: the board slot. The board (#49), the event queue (#50) and the game flows (#51–#56) fill it;
 * until then it shows the seat and the journal position, which the e2e test reads.
 */
import type { RoomSession } from '../net/session.ts';
import { BoardCanvas } from '../board/BoardCanvas.tsx';

export function MatchScreen({ session }: { session: RoomSession }) {
  return (
    <main className="screen match">
      <BoardCanvas />
      <p
        className="debug"
        data-testid="match"
        data-seat={session.welcome?.seat ?? 'spectator'}
        data-seq={session.state?.seq ?? ''}
        aria-hidden="true"
      />
    </main>
  );
}
