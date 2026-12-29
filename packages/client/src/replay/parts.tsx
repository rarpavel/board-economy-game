/** What a match shown to someone who does not play it is made of: a past one by turns (З790), a friend's live one (З930). */
import type { SkinManifest } from '@rollisle/skins';
import type { ComponentProps } from 'react';
import { BoardCanvas } from '../board/BoardCanvas.tsx';
import type { BoardEvents } from '../board/boardEvents.ts';
import type { Config, State } from '../board/model.ts';
import { ZoomControls } from '../board/ZoomControls.tsx';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { LayoutClass } from '../layout/layoutClass.ts';
import { CashCounter } from '../match/CashCounter.tsx';
import { CellCard } from '../match/CellCard.tsx';
import { LoadingBoard } from '../match/LoadingBoard.tsx';
import type { SeatNamer } from '../match/seatNames.ts';
import { SeatPortrait } from '../match/SeatPortrait.tsx';
import { PlanLayer, type JournalLine } from '../plan/PlanLayer.tsx';
import { skinGroupVars } from '../skin/palette.ts';

type CashCounterProps = ComponentProps<typeof CashCounter>;

export function PlayersRow({
  state,
  nick,
  cashKey,
  money,
  mode,
  wake,
}: {
  readonly state: State;
  readonly nick: SeatNamer;
  /** A new one = the cash counters start over at the state's cash. */
  readonly cashKey: number;
  readonly money: CashCounterProps['feed'];
  readonly mode: CashCounterProps['mode'];
  readonly wake: CashCounterProps['wake'];
}) {
  const { t } = useI18n();
  const turnOf = state.turn?.seat ?? null;
  return (
    <ol className="replay-players">
      {state.seats.map((s) => (
        <li
          key={s.seat}
          data-testid="player"
          data-seat={s.seat}
          data-out={s.status === 'active' ? undefined : 'true'}
          aria-current={turnOf === s.seat ? 'step' : undefined}
        >
          <SeatPortrait seat={s.seat} size="sm" />
          <span className="nick">{nick(s.seat)}</span>
          {s.status === 'active' ? (
            <CashCounter
              key={cashKey}
              seat={s.seat}
              cash={s.cash}
              feed={money}
              mode={mode}
              wake={wake}
            />
          ) : (
            <span className="meta">{t('ui.hud.out')}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

export function BoardPane({
  board,
  state,
  config,
  you,
  layout,
  skin,
  journal,
  motionTestId,
}: {
  readonly board: BoardEvents;
  readonly state: State;
  readonly config: Config;
  readonly you: number | null;
  readonly layout: LayoutClass;
  readonly skin: SkinManifest | null;
  readonly journal: readonly JournalLine[];
  readonly motionTestId: string;
}) {
  const { view } = board;
  return (
    <div className="replay-board" style={skinGroupVars(skin)}>
      <PlanLayer
        state={state}
        config={config}
        you={you}
        timers={null}
        zapas={NO_ZAPAS}
        skin={skin}
        journal={journal}
        onPreview={board.previewCell}
        onPick={board.pickCell}
      />
      {view === null && <LoadingBoard />}
      <div className="board-wrap" ref={board.boardWrap}>
        <BoardCanvas
          fill
          onReady={board.onReady}
          onTap={board.onBoardTap}
          onScale={board.onScale}
          onResize={board.onResize}
        />
        {layout === 'desktop' && view !== null && (
          <ZoomControls onZoom={board.zoomBoard} onCentre={board.centreBoard} />
        )}
        {board.picked !== null && (
          // As a spectator: the card tells of the cell and offers nothing to do with it.
          <CellCard
            state={state}
            config={config}
            cell={board.picked}
            skin={skin}
            you={null}
            atTop={view?.cardAtTop(board.picked) ?? false}
            onClose={board.closePicked}
            floating
          />
        )}
      </div>
      <p
        ref={board.debug}
        className="debug"
        data-motion="idle"
        data-camera="still"
        data-testid={motionTestId}
        aria-hidden="true"
      />
    </div>
  );
}

const NO_ZAPAS: ReadonlyMap<number, number> = new Map();

/** The centre of a seat's cash over this board, in viewport px, for the coins paid to it. */
export function cashCentre(seat: number): { x: number; y: number } | null {
  const r = document
    .querySelector(`.replay-players [data-seat="${seat}"] [data-testid="cash"]`)
    ?.getBoundingClientRect();
  return r === undefined || r.width === 0
    ? null
    : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
