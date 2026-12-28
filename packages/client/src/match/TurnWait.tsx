/**
 * Others' turn in the side panel's «Хід» tab (spec §25 З702): it was an empty tab with one line. It shows the viewer's
 * place by capital, whose turn comes before theirs, and the card of the cell where the player who moves now stands
 * (its owner, rent and «Хочу це»). The state is the picture the board has played, so nothing runs ahead of it.
 */
import type { ReactNode } from 'react';
import type { SkinManifest } from '@rollisle/skins';
import type { Config, State } from '../board/model.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { CellCard } from './CellCard.tsx';
import { useSeatName } from './seatNames.ts';

/**
 * Seats that move after the current one, in turn order: up to the viewer, or the whole circle for one who does not
 * play or misses the next turn. A seat that misses its turn (D167) is not named. Null when it is not known who still
 * moves (the last round) or nobody does.
 */
export function seatsNext(
  state: State,
  me: number | null,
): { readonly before: readonly number[]; readonly you: boolean } | null {
  const now = state.turn?.seat;
  if (now === undefined || state.lastRound) return null;
  const seats = state.seats;
  const at = seats.findIndex((s) => s.seat === now);
  const before: number[] = [];
  for (let i = 1; i < seats.length; i += 1) {
    const s = seats[(at + i) % seats.length];
    if (s === undefined || s.status !== 'active' || s.skipTurns > 0) continue;
    if (s.seat === me) return { before, you: true };
    before.push(s.seat);
  }
  return before.length === 0 ? null : { before, you: false };
}

export function TurnWait({
  state,
  config,
  me,
  skin,
  place,
}: {
  state: State;
  config: Config;
  me: number | null;
  skin: SkinManifest | null;
  /** The viewer's place by capital; null for one who does not play. */
  place: ReactNode;
}) {
  const { t } = useI18n();
  const seatName = useSeatName();
  const next = seatsNext(state, me);
  const names = next?.before.map(seatName).join(', ') ?? '';
  const cell = state.seats.find((s) => s.seat === state.turn?.seat)?.position;
  return (
    <div className="turn-wait" data-testid="turn-wait">
      {(place !== null || next !== null) && (
        <div className="turn-wait-line">
          {place}
          {next !== null && (
            <p data-testid="turn-next">
              {!next.you
                ? t('ui.panel.next', { names })
                : next.before.length === 0
                  ? t('ui.panel.nextIsYou')
                  : t('ui.panel.nextThenYou', { names })}
            </p>
          )}
        </div>
      )}
      {cell !== undefined && (
        <CellCard
          inPanel
          state={state}
          config={config}
          cell={cell}
          skin={skin}
          you={me}
          atTop={false}
        />
      )}
    </div>
  );
}
