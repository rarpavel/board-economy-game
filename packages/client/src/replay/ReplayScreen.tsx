/**
 * Spec §25 З790: a past match on its own board, turn by turn: forward (played as it was), back, along the slider, on
 * its own, or straight to a turning point (З640). Over the profile and apart from the match screen: nothing here
 * talks to a room. The board, the money, the journal's lines and the names are the live match's own.
 */
import type { SkinManifest } from '@rollisle/skins';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { BoardCanvas } from '../board/BoardCanvas.tsx';
import { useBoardEvents, type EventFeed } from '../board/boardEvents.ts';
import { playerOfSeat, type State } from '../board/model.ts';
import { ZoomControls } from '../board/ZoomControls.tsx';
import { TranslateProvider, useI18n } from '../i18n/I18nProvider.tsx';
import { useLayoutClass } from '../layout/useLayoutClass.ts';
import { useBoardPlaying } from '../match/boardHold.ts';
import { skinCellName, skinGroupName } from '../match/buyCard.ts';
import { cellName } from '../match/CardPanel.tsx';
import { CashCounter } from '../match/CashCounter.tsx';
import { CellCard } from '../match/CellCard.tsx';
import { historyJournal } from '../match/historyJournal.ts';
import { JournalList } from '../match/JournalList.tsx';
import { LoadingBoard } from '../match/LoadingBoard.tsx';
import { momentText } from '../match/momentText.ts';
import { createBoardSignal, createMoneyFeed } from '../match/moneyFeed.ts';
import { useSeatColour } from '../match/seatColours.ts';
import { SeatNamesProvider } from '../match/seatNames.ts';
import { SeatPortrait, SeatPortraitsProvider } from '../match/SeatPortrait.tsx';
import { storyMoments, type Moment } from '../match/story.ts';
import { useMotionSettings } from '../motion/settings.ts';
import type { Replay } from '../net/matchReplay.ts';
import type { PastMatch } from '../net/pastMatch.ts';
import { JOURNAL_MAX, PlanLayer } from '../plan/PlanLayer.tsx';
import { pastNick } from '../profile/pastNick.ts';
import { skinGroupVars } from '../skin/palette.ts';
import { hasSea } from '../skin/roomSkin.ts';
import { SkinArtProvider } from '../skin/SkinArt.tsx';
import { skinCardBadge, skinTerms, withSkinTerms } from '../skin/terms.ts';
import { Slider } from '../ui/forms/index.ts';
import { Button, Icon } from '../ui/index.ts';
import { useBackCloses } from '../ui/overlay/backCloses.ts';
import { CloseButton } from '../ui/overlay/index.ts';
import { useModalLayer } from '../ui/overlay/useModalLayer.ts';
import { momentFrame } from './moments.ts';
import { useBoardSkin } from './useBoardSkin.ts';
import './replay.css';

/** «Програвати»: how long a finished turn stands before the next one, with the board's motion and without it. */
export const DWELL_MS = { moving: 900, still: 1600 } as const;

export interface ReplayScreenProps {
  readonly match: PastMatch;
  readonly replay: Replay;
  readonly onClose: () => void;
}

export function ReplayScreen(props: ReplayScreenProps) {
  const { t } = useI18n();
  const { container, state, panelRef } = useModalLayer(true, 'modal', props.onClose);
  useBackCloses(props.onClose);
  if (container === null) return null;
  return createPortal(
    <div
      ref={panelRef}
      className="rl-ov replay"
      data-state={state}
      role="dialog"
      aria-modal="true"
      aria-label={t('ui.replay.title')}
      tabIndex={-1}
      data-testid="replay"
    >
      <ReplayBoard {...props} />
    </div>,
    container,
  );
}

/** What stands on the screen; a new `token` = a jump: what the board and the counters still play is stale. */
interface Shown {
  readonly at: number;
  readonly state: State;
  readonly token: { readonly jump: number };
}

function ReplayBoard({ match, replay, onClose }: ReplayScreenProps) {
  const { t: catalogueT, locale } = useI18n();
  const layout = useLayoutClass();
  const motion = useMotionSettings();
  const { frames, config, seat: you } = replay;
  const last = frames.length - 1;
  const [shown, setShown] = useState<Shown>(() => ({
    at: 0,
    state: (frames[0] as Replay['frames'][number]).state,
    token: { jump: 0 },
  }));
  const { at, state } = shown;
  /** Events of the frame that the board has played: the log does not run ahead of it. */
  const [heard, setHeard] = useState(Infinity);
  const [auto, setAuto] = useState(false);
  const [moment, setMoment] = useState<Moment | null>(null);
  const [money] = useState(createMoneyFeed);
  const [events] = useState(createBoardSignal);
  const listeners = useRef(new Set<Parameters<EventFeed>[0]>());
  const feed = useCallback<EventFeed>((listener) => {
    listeners.current.add(listener);
    return () => listeners.current.delete(listener);
  }, []);
  const seatRef = useRef<number | null>(you);
  const latest = useRef<State | null>(state);
  latest.current = state;
  /** The board's words come from the skin, which loads for the board's own view: read through a ref. */
  const text = useRef<{ t: typeof catalogueT; manifest: SkinManifest | null }>({
    t: catalogueT,
    manifest: null,
  });
  const board = useBoardEvents({
    config,
    state,
    feed,
    welcome: shown.token,
    layout,
    motion,
    sea: hasSea(match.skin),
    seatRef,
    latest,
    onEvent: () => setHeard((n) => n + 1),
    diceLabel: ([a, b]) =>
      text.current.t(a === b ? 'ui.dice.double' : 'ui.dice.sum', {
        a: String(a),
        b: String(b),
        sum: String(a + b),
      }),
    globalBadge: (cardId) => skinCardBadge(text.current.manifest, cardId, locale),
    coinTarget: cashCentre,
    onCoinsLanded: (seat, amount) => money.landed(seat, amount),
    onCoinsPaid: (seat, amount) => money.paid(seat, amount),
    onBusy: (busy) => {
      money.busy(busy);
      if (!busy) setHeard(Infinity);
    },
    onEvents: (playing) => events.busy(playing),
  });
  const { view } = board;
  const colourOf = useSeatColour();
  useEffect(() => {
    view?.setColours(new Map(match.seats.map(({ seat }) => [playerOfSeat(seat), colourOf(seat)])));
  }, [view, match.seats, colourOf]);
  const skin = useBoardSkin(view, config, match.skin, locale);
  const manifest = skin?.manifest ?? null;
  const t = useMemo(
    () => withSkinTerms(catalogueT, skinTerms(manifest, locale)),
    [catalogueT, manifest, locale],
  );
  text.current = { t, manifest };
  const nick = useMemo(() => pastNick(match, t), [match, t]);
  const portrait = useCallback(
    (seat: number): string | undefined => {
      const role = state.seats.find((s) => s.seat === seat)?.role ?? null;
      return role === null ? undefined : manifest?.roles[role]?.portrait;
    },
    [state.seats, manifest],
  );
  const cellLabel = (cell: number): string =>
    skinCellName(manifest, cell, locale) ?? cellName(t, cell);

  /** Straight to the end of frame `i`, without playing it. */
  const stand = (i: number): void => {
    const f = frames[i];
    if (f === undefined) return;
    view?.clearMarks();
    setHeard(Infinity);
    // A copy: the board takes a state it already has for no change, and would leave the tokens where they were.
    setShown((s) => ({ at: i, state: { ...f.state }, token: { jump: s.token.jump + 1 } }));
  };
  /** Plays frame `i` from the end of the one before it. */
  const play = (i: number): void => {
    const f = frames[i];
    if (f === undefined || i === 0) return;
    if (money.playing || at !== i - 1) flushSync(() => stand(i - 1));
    setHeard(0);
    // The events first: a still board given a new state puts its tokens there at once.
    for (const b of f.batches) for (const l of listeners.current) l(b.seq, b.events);
    setShown((s) => ({ ...s, at: i, state: f.state }));
    // Nothing to play («Без анімацій», a turn the board has no events for): the log is whole now.
    if (!money.playing) setHeard(Infinity);
  };
  const go = (then: () => void): void => {
    setAuto(false);
    setMoment(null);
    then();
  };
  const next = useRef(play);
  next.current = play;
  const playing = useBoardPlaying(events);
  const ready = view !== null;
  useEffect(() => {
    if (!auto || playing || !ready) return;
    if (at >= last) {
      setAuto(false);
      return;
    }
    const wait = motion.mode === 'none' ? DWELL_MS.still : DWELL_MS.moving;
    const id = window.setTimeout(() => next.current(at + 1), wait);
    return () => window.clearTimeout(id);
  }, [auto, playing, ready, at, last, motion.mode]);

  const moments = useMemo(
    () => (match.story === null ? [] : storyMoments(match.story, you)),
    [match.story, you],
  );
  const frameName = (i: number): string =>
    i === 0
      ? t('ui.story.start')
      : i === last
        ? t('ui.replay.end')
        : t('ui.replay.turn', { n: String(i), total: String(last - 1) });
  const turnOf = state.turn?.seat ?? null;
  const journal = useMemo(() => {
    let left = heard;
    const batches = (frames[at]?.batches ?? []).map((b) => {
      const part = b.events.slice(0, left);
      left -= part.length;
      return { seq: b.seq, events: part };
    });
    return historyJournal(
      batches,
      {
        me: you,
        t,
        locale,
        name: nick,
        cellName: (cell) => skinCellName(manifest, cell, locale) ?? cellName(t, cell),
      },
      JOURNAL_MAX,
    );
  }, [frames, at, heard, you, t, locale, nick, manifest]);
  const words = {
    t,
    locale,
    you,
    nick,
    cellLabel,
    groupLabel: (g: Parameters<typeof skinGroupName>[1]) => skinGroupName(manifest, g, locale) ?? g,
  };

  return (
    <TranslateProvider t={t}>
      <SkinArtProvider imageUrl={skin?.imageUrl ?? null}>
        <SeatNamesProvider value={nick}>
          <SeatPortraitsProvider value={portrait}>
            <div className="replay-side">
              <header className="replay-head">
                <div className="replay-where" aria-live="polite">
                  <h2 data-testid="replay-at">{frameName(at)}</h2>
                  <p className="meta">
                    {t('ui.plan.round', { round: String(state.round) })}
                    {turnOf !== null && ` · ${nick(turnOf)}`}
                  </p>
                </div>
                <CloseButton label={t('ui.common.close')} onClick={onClose} />
              </header>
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
                        // A jump: the new cash at once, not as money gained or lost in the turn that plays next.
                        key={shown.token.jump}
                        seat={s.seat}
                        cash={s.cash}
                        feed={money}
                        mode={motion.mode}
                        wake={board.wakeMotion}
                      />
                    ) : (
                      <span className="meta">{t('ui.hud.out')}</span>
                    )}
                  </li>
                ))}
              </ol>
              <div
                className="replay-log"
                aria-live="polite"
                tabIndex={0}
                role="group"
                aria-label={t('ui.plan.journal')}
              >
                {moment !== null && (
                  <p className="replay-moment" data-testid="replay-moment">
                    {momentText(moment, words)}
                  </p>
                )}
                {journal.length > 0 && <JournalList journal={journal} you={you} />}
              </div>
              <div className="replay-controls">
                {moments.length > 0 && (
                  <div className="replay-moments" role="group" aria-label={t('ui.replay.moments')}>
                    {moments.map((m) => (
                      <Button
                        key={m.kind}
                        className="replay-to"
                        aria-pressed={moment === m}
                        aria-label={`${t('ui.plan.round', { round: String(m.round) })}. ${momentText(m, words)}`}
                        onClick={() =>
                          go(() => {
                            play(momentFrame(replay, m));
                            setMoment(m);
                          })
                        }
                      >
                        <Icon name="star" size={16} />
                        {t('ui.plan.round', { round: String(m.round) })}
                      </Button>
                    ))}
                  </div>
                )}
                <Slider
                  label={t('ui.replay.slider')}
                  hideLabel
                  value={at}
                  min={0}
                  max={last}
                  onChange={(i) => go(() => stand(i))}
                  valueText={frameName}
                  testId="replay-slider"
                />
              </div>
              <div className="replay-steps">
                <Button
                  className="replay-prev"
                  aria-label={t('ui.replay.prev')}
                  aria-disabled={at === 0 || undefined}
                  onClick={() => at > 0 && go(() => stand(at - 1))}
                  data-testid="replay-prev"
                >
                  <Icon name="back" size={22} />
                </Button>
                <Button
                  variant="primary"
                  data-autofocus=""
                  aria-disabled={at === last || !ready || undefined}
                  onClick={() => at < last && ready && go(() => play(at + 1))}
                  data-testid="replay-next"
                >
                  {t('ui.replay.next')}
                </Button>
                <Button
                  aria-disabled={at === last || undefined}
                  onClick={() => {
                    setMoment(null);
                    if (at < last) setAuto(!auto);
                  }}
                  aria-label={t(auto ? 'ui.replay.pause' : 'ui.replay.play')}
                  data-testid="replay-auto"
                >
                  <PlayIcon playing={auto} />
                </Button>
              </div>
            </div>
            <div className="replay-board" style={skinGroupVars(manifest)}>
              <PlanLayer
                state={state}
                config={config}
                you={you}
                timers={null}
                zapas={NO_ZAPAS}
                skin={manifest}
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
                    skin={manifest}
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
                data-testid="replay-motion"
                aria-hidden="true"
              />
            </div>
          </SeatPortraitsProvider>
        </SeatNamesProvider>
      </SkinArtProvider>
    </TranslateProvider>
  );
}

/** Play or pause, drawn as the Rollisle set (24 grid, round strokes); only this screen needs them. */
function PlayIcon({ playing }: { readonly playing: boolean }) {
  return (
    <svg className="rl-icon replay-play" viewBox="0 0 24 24" focusable="false" aria-hidden>
      <path d={playing ? 'M8.5 5.5v13M15.5 5.5v13' : 'M8 5l11 7-11 7z'} />
    </svg>
  );
}

const NO_ZAPAS: ReadonlyMap<number, number> = new Map();

/** The centre of a seat's cash over this board, in viewport px, for the coins paid to it. */
function cashCentre(seat: number): { x: number; y: number } | null {
  const r = document
    .querySelector(`.replay-players [data-seat="${seat}"] [data-testid="cash"]`)
    ?.getBoundingClientRect();
  return r === undefined || r.width === 0
    ? null
    : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
