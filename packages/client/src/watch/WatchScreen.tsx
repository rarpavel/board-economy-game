/**
 * Spec §25 З930: a friend's match, live, for someone who does not play it: the board, everyone's money, the journal
 * and the clock, exactly what the room shows to all. Nothing to press but «Закрити» and the board itself. The parts
 * are those of a past match (replay/).
 */
import type { SkinManifest } from '@rollisle/skins';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ENDPOINT, hubToken } from '../app/endpoint.ts';
import { useBoardEvents, type EventFeed } from '../board/boardEvents.ts';
import { playerOfSeat, type Config, type State } from '../board/model.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { TranslateProvider, useI18n } from '../i18n/I18nProvider.tsx';
import { useLayoutClass } from '../layout/useLayoutClass.ts';
import { skinCellName } from '../match/buyCard.ts';
import { cellName } from '../match/CardPanel.tsx';
import { ClockBar } from '../match/ClockBar.tsx';
import { ClockStopped } from '../match/clockStopped.ts';
import { historyJournal, type HistoryBatch } from '../match/historyJournal.ts';
import { JournalList } from '../match/JournalList.tsx';
import { LoadingBoard } from '../match/LoadingBoard.tsx';
import { createMoneyFeed } from '../match/moneyFeed.ts';
import { presenceBySeat } from '../match/presence.ts';
import { SeatColoursProvider, seatColours } from '../match/seatColours.ts';
import { SeatNamesProvider, seatNamer } from '../match/seatNames.ts';
import { SeatPortraitsProvider } from '../match/SeatPortrait.tsx';
import { useMotionSettings } from '../motion/settings.ts';
import { applyMessage, emptySession, rejoinedSession, type RoomSession } from '../net/session.ts';
import { openWatch, watchFailure, type OpenWatch, type WatchEnd } from '../net/watch.ts';
import { JOURNAL_MAX } from '../plan/PlanLayer.tsx';
import { BoardPane, cashCentre, PlayersRow } from '../replay/parts.tsx';
import { useBoardSkin } from '../replay/useBoardSkin.ts';
import { hasSea } from '../skin/roomSkin.ts';
import { SkinArtProvider } from '../skin/SkinArt.tsx';
import { skinCardBadge, skinTerms, withSkinTerms } from '../skin/terms.ts';
import { Banner, Button } from '../ui/index.ts';
import { useBackCloses } from '../ui/overlay/backCloses.ts';
import { CloseButton } from '../ui/overlay/index.ts';
import { useModalLayer } from '../ui/overlay/useModalLayer.ts';
import '../replay/replay.css';
import './watch.css';

/** Waits before each new try after a lost connection; then the person decides. */
export const RETRY_MS = [1000, 2000, 4000, 8000] as const;
/** Actions whose lines the journal can still hold. */
const LOG_KEPT = 80;

export interface WatchScreenProps {
  readonly matchId: string;
  readonly onClose: () => void;
  /** Tests: the room and the session token. */
  readonly connect?: OpenWatch;
  readonly token?: () => Promise<string | null>;
}

const connectHere: OpenWatch = (matchId, h, token) => openWatch(ENDPOINT, matchId, h, token);

type Link = 'joining' | 'live' | 'lost' | 'failed' | Exclude<WatchEnd, 'network'>;

const WORDS: Record<Exclude<Link, 'joining' | 'live'>, MessageKey> = {
  lost: 'ui.watch.lost',
  failed: 'ui.watch.failed',
  refused: 'ui.watch.refused',
  ended: 'ui.watch.ended',
  replaced: 'ui.watch.replaced',
};

export function WatchScreen(props: WatchScreenProps) {
  const { t } = useI18n();
  const { container, state, panelRef } = useModalLayer(true, 'modal', props.onClose);
  useBackCloses(props.onClose);
  const watched = useWatch(props);
  if (container === null) return null;
  const { session, link } = watched;
  const config = session.welcome?.config ?? null;
  return createPortal(
    <div
      ref={panelRef}
      className="rl-ov replay watch"
      data-state={state}
      role="dialog"
      aria-modal="true"
      aria-label={t('ui.watch.title')}
      tabIndex={-1}
      data-testid="watch"
      data-link={link}
    >
      {config !== null && session.state !== null ? (
        <WatchBoard {...watched} config={config} state={session.state} onClose={props.onClose} />
      ) : (
        <>
          <div className="replay-side">
            <header className="replay-head">
              <div className="replay-where">
                <h2>{t('ui.watch.title')}</h2>
              </div>
              <CloseButton label={t('ui.common.close')} onClick={props.onClose} />
            </header>
            <WatchLine link={link} retry={watched.retry} finished={null} />
          </div>
          <div className="replay-board">
            {(link === 'joining' || link === 'lost') && <LoadingBoard />}
          </div>
        </>
      )}
    </div>,
    container,
  );
}

interface Watched {
  readonly session: RoomSession;
  readonly link: Link;
  readonly feed: EventFeed;
  readonly retry: () => void;
}

/** Joins the match, joins it anew after a lost connection, and leaves with the screen. */
function useWatch({ matchId, connect = connectHere, token = hubToken }: WatchScreenProps): Watched {
  const [session, setSession] = useState(() => emptySession(matchId));
  const [link, setLink] = useState<Link>('joining');
  const [round, setRound] = useState(0);
  const listeners = useRef(new Set<Parameters<EventFeed>[0]>());
  const feed = useCallback<EventFeed>((listener) => {
    listeners.current.add(listener);
    return () => listeners.current.delete(listener);
  }, []);
  const deps = useRef({ connect, token });
  deps.current = { connect, token };
  useEffect(() => {
    let live = true;
    let leave: (() => void) | null = null;
    let timer: number | undefined;
    let tries = 0;
    const lost = (): void => {
      const wait = RETRY_MS[tries];
      tries += 1;
      if (wait === undefined) return setLink('failed');
      setLink('lost');
      timer = window.setTimeout(() => void join(), wait);
    };
    const over = (why: WatchEnd): void => {
      if (!live) return;
      leave = null;
      if (why === 'network') lost();
      else setLink(why);
    };
    const join = async (): Promise<void> => {
      // The room may speak before the join is answered here.
      let open = false;
      try {
        const who = await deps.current.token();
        // Closed meanwhile: a join now would take the place of the screen that is open.
        if (!live) return;
        const link = await deps.current.connect(
          matchId,
          {
            onMessage: (msg) => {
              if (!live) return;
              if (!open) {
                open = true;
                tries = 0;
                setLink('live');
                setSession((s) => rejoinedSession(s, matchId, []));
              }
              if (msg.type === 'events') for (const l of listeners.current) l(msg.seq, msg.events);
              setSession((s) => applyMessage(s, msg));
            },
            onEnd: over,
          },
          who,
        );
        if (live) leave = link.leave;
        else link.leave();
      } catch (e) {
        over(watchFailure(e));
      }
    };
    void join();
    return () => {
      live = false;
      window.clearTimeout(timer);
      leave?.();
    };
  }, [matchId, round]);
  const retry = useCallback(() => {
    setLink('joining');
    setRound((n) => n + 1);
  }, []);
  return { session, link, feed, retry };
}

/** What stands between them and the match, if anything. */
function WatchLine({
  link,
  retry,
  finished,
}: {
  readonly link: Link;
  readonly retry: () => void;
  /** The line of a match played to its end, null while it goes on. */
  readonly finished: string | null;
}) {
  const { t } = useI18n();
  const words = finished ?? (link === 'joining' || link === 'live' ? null : t(WORDS[link]));
  return (
    <div role="status" className="watch-line">
      {words !== null && (
        <Banner tone="hint" testId="watch-line">
          {words}
        </Banner>
      )}
      {finished === null && link === 'failed' && (
        <Button onClick={retry} data-testid="watch-retry">
          {t('ui.watch.retry')}
        </Button>
      )}
    </div>
  );
}

function WatchBoard({
  session,
  config,
  state,
  link,
  feed,
  retry,
  onClose,
}: Watched & {
  readonly config: Config;
  readonly state: State;
  readonly onClose: () => void;
}) {
  const { t: catalogueT, locale } = useI18n();
  const layout = useLayoutClass();
  const motion = useMotionSettings();
  const [money] = useState(createMoneyFeed);
  /** What the board has played, on top of what was before this (re)join. */
  const [played, setPlayed] = useState<readonly HistoryBatch[]>([]);
  const add = (more: readonly HistoryBatch[]): void =>
    setPlayed((was) => [...was, ...more].slice(-LOG_KEPT));
  const seatRef = useRef<number | null>(null);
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
    welcome: session.welcome,
    layout,
    motion,
    sea: hasSea(session.roomSkin),
    seatRef,
    latest,
    onEvent: ({ seq, event }) => add([{ seq, events: [event] }]),
    onResync: (dropped) => add(dropped.map(({ seq, event }) => ({ seq, events: [event] }))),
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
    onBusy: (busy) => money.busy(busy),
  });
  const { view } = board;
  const { history, watchSeats, presence } = session;
  // The room's own history is whole up to this (re)join: what was played before it is in there.
  useEffect(() => {
    setPlayed([]);
  }, [history]);
  const seatCount = state.seats.length;
  const colourOf = useMemo(() => seatColours(seatCount, watchSeats), [seatCount, watchSeats]);
  useEffect(() => {
    view?.setColours(
      new Map(Array.from({ length: seatCount }, (_, i) => [playerOfSeat(i), colourOf(i)])),
    );
  }, [view, seatCount, colourOf]);
  const skin = useBoardSkin(view, config, session.roomSkin, locale);
  const manifest = skin?.manifest ?? null;
  const t = useMemo(
    () => withSkinTerms(catalogueT, skinTerms(manifest, locale)),
    [catalogueT, manifest, locale],
  );
  text.current = { t, manifest };
  const nick = useMemo(
    () => seatNamer(watchSeats, presenceBySeat(presence), t, null, watchSeats),
    [watchSeats, presence, t],
  );
  const portrait = useCallback(
    (seat: number): string | undefined => {
      const role = state.seats.find((s) => s.seat === seat)?.role ?? null;
      return role === null ? undefined : manifest?.roles[role]?.portrait;
    },
    [state.seats, manifest],
  );
  const journal = useMemo(
    () =>
      historyJournal(
        [...(history?.batches ?? []), ...played],
        {
          me: null,
          t,
          locale,
          name: nick,
          cellName: (cell) => skinCellName(manifest, cell, locale) ?? cellName(t, cell),
        },
        JOURNAL_MAX,
      ),
    [history, played, t, locale, nick, manifest],
  );
  const turnOf = state.turn?.seat ?? null;
  const first = state.result?.ranking[0];
  const finished =
    state.status !== 'finished'
      ? null
      : first === undefined
        ? t('ui.watch.ended')
        : t('ui.watch.finished', { nick: nick(first) });
  return (
    <TranslateProvider t={t}>
      <SkinArtProvider imageUrl={skin?.imageUrl ?? null}>
        <SeatNamesProvider value={nick}>
          <SeatColoursProvider value={colourOf}>
            <SeatPortraitsProvider value={portrait}>
              <div className="replay-side">
                <header className="replay-head">
                  <div className="replay-where">
                    <h2>{t('ui.watch.title')}</h2>
                    <p className="meta" data-testid="watch-turn">
                      {t('ui.plan.round', { round: String(state.round) })}
                      {turnOf !== null && ` · ${nick(turnOf)}`}
                    </p>
                    <ClockStopped.Provider
                      value={link !== 'live' || session.storagePaused || session.soloPaused}
                    >
                      <ClockBar session={session} state={state} />
                    </ClockStopped.Provider>
                  </div>
                  <CloseButton label={t('ui.common.close')} onClick={onClose} />
                </header>
                <PlayersRow
                  state={state}
                  nick={nick}
                  cashKey={0}
                  money={money}
                  mode={motion.mode}
                  wake={board.wakeMotion}
                />
                <div
                  className="replay-log"
                  tabIndex={0}
                  role="group"
                  aria-label={t('ui.plan.journal')}
                >
                  <JournalList journal={journal} you={null} />
                </div>
                <p className="visually-hidden" aria-live="polite">
                  {journal[0]?.text}
                </p>
                <WatchLine link={link} retry={retry} finished={finished} />
              </div>
              <BoardPane
                board={board}
                state={state}
                config={config}
                you={null}
                layout={layout}
                skin={manifest}
                journal={journal}
                motionTestId="watch-motion"
              />
            </SeatPortraitsProvider>
          </SeatColoursProvider>
        </SeatNamesProvider>
      </SkinArtProvider>
    </TranslateProvider>
  );
}
