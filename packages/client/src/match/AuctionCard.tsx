/**
 * Auction card (ux-spec-v2 §6.5, #52): the high bid and leader in large text, bids in one row
 * («Почати з 95 · +10 · +19 · +48» for a nominal of 190), «Пас» on the far edge with a 500 ms guard (D172), the
 * leader sees «Ти лідер», «Торги на площі» shows its cap and «Власник не ставить». The auctioneer sees who is still
 * bidding (§7). Bids carry `expectedHigh`, so a bid that lost a race is rejected, never misapplied.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ClientIntent } from '@rollisle/protocol';
import type { SkinManifest } from '@rollisle/skins';
import type { Config, State } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useSeatName } from './seatNames.ts';
import type { RoomSession } from '../net/session.ts';
import { activeAuction, auctionRole, stillIn, type Auction } from './auction.ts';
import { CardHint } from './CardHint.tsx';
import { TimerRing } from './TimerRing.tsx';
import { buyCardModel } from './buyCard.ts';
import { groupAfter } from './groupAfter.ts';
import { bpPercent } from './roleText.ts';
import { cellName } from './CardPanel.tsx';
import { DecisionCard, Money } from '../ui/hud/index.ts';
import { SeatPortrait } from './SeatPortrait.tsx';
import { Icon } from '../ui/icon/index.ts';
import { useSkinArtUrl } from '../skin/SkinArt.tsx';
import { useMotionSettings } from '../motion/settings.ts';
import type { MotionMode } from '../motion/timing.ts';
import './cards-v2.css';
import type { DeviceRound } from '../device/deviceLink.ts';
import { TableBids } from './TableBids.tsx';
import { useReceivedAt } from './useReceivedAt.ts';
import { focusIfFree } from '../plan/matchKeys.ts';

/** D172: «Пас» ignores taps for this long after the card or the high bid changes. */
export const PASS_GUARD_MS = 500;
/** How long the «outbid» shake class stays on (the animation itself is 240 ms, CSS). */
const OUTBID_MS = 400;

export interface AuctionCardProps {
  readonly session: RoomSession;
  readonly send: (action: ClientIntent) => void;
  /** Skin pack for the cell and group names (#84); null until it loads. */
  readonly skin?: SkinManifest | null;
  /**
   * The dock's hero row on a phone held upright (plan screen «Аукціон»): the bids go there, «Пас» stays in the card.
   * Null keeps the bids in the card (landscape, tablet, desktop).
   */
  readonly bidsTarget?: HTMLElement | null;
  /** З1000: the device lies on the table: everyone round it bids on this card. Null = the viewer's own card. */
  readonly round?: DeviceRound | null;
}

/** How long the «Продано» stamp holds the closed auction before it goes (G7, game feel M4); 0 = no stamp. */
export const SOLD_MS: Readonly<Record<MotionMode, number>> = {
  normal: 900,
  fast: 540,
  reduced: 700,
  none: 0,
};

/** The last auction with its high bid, kept for the stamp once the room closes it. */
interface Closed {
  readonly auction: Auction;
  readonly config: Config;
}

export function AuctionCard({
  session,
  send,
  skin = null,
  bidsTarget = null,
  round = null,
}: AuctionCardProps) {
  const state = session.state;
  const config = session.welcome?.config ?? null;
  const auction = state === null ? null : activeAuction(state);
  const { mode } = useMotionSettings();
  const last = useRef<Closed | null>(null);
  const [closed, setClosed] = useState<Closed | null>(null);
  const live = auction !== null && config !== null ? { auction, config } : null;
  // Before paint, so the slot never shows a frame without the card between the live auction and its stamp.
  useLayoutEffect(() => {
    if (live !== null) {
      last.current = live;
      setClosed(null);
      return;
    }
    const was = last.current;
    last.current = null;
    if (was === null || was.auction.high === null || SOLD_MS[mode] === 0) return;
    setClosed(was);
    const id = window.setTimeout(() => setClosed(null), SOLD_MS[mode]);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [live?.auction]);
  if (state === null || config === null || auction === null) {
    return closed === null ? null : (
      <SoldView closed={closed} skin={skin} me={session.welcome?.seat ?? null} />
    );
  }
  return (
    <AuctionView
      key={`${auction.cell}:${auction.reason}`}
      session={session}
      state={state}
      config={config}
      auction={auction}
      send={send}
      skin={skin}
      bidsTarget={bidsTarget}
      round={round}
    />
  );
}

/** The leader and the price under the bid, for the live card and the stamp. */
function Lead({ seat, bid, me }: { seat: number; bid: number; me: number | null }) {
  const { t } = useI18n();
  const seatName = useSeatName();
  return (
    <div className="auction-lead" key={`${seat}:${bid}`}>
      <SeatPortrait seat={seat} />
      <div className="auction-bid">
        <span className="by">
          {t('ui.auction.bidBy', {
            nick: seat === me ? t('ui.hud.you') : seatName(seat),
          })}
        </span>
        <Money amount={bid} size="xl" />
      </div>
    </div>
  );
}

/**
 * The closed auction for a moment with «Продано» stamped over it (G7). Only a picture: the result itself is the toast
 * and the live region, so the card is hidden from screen readers and takes no taps.
 */
function SoldView({
  closed,
  skin,
  me,
}: {
  closed: Closed;
  skin: SkinManifest | null;
  me: number | null;
}) {
  const { t, locale } = useI18n();
  const { auction, config } = closed;
  const card = buyCardModel(config, auction.cell, skin, locale);
  const art = useSkinArtUrl(card?.art);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    ref.current?.setAttribute('inert', '');
  }, []);
  if (auction.high === null) return null;
  return (
    <div ref={ref} className="auction-sold-wrap" aria-hidden="true">
      <DecisionCard
        className="auction-sold"
        testId="auction-sold"
        label={t('ui.auction.stamp')}
        group={card === null ? undefined : card.group === null ? 'infra' : card.group.toLowerCase()}
        tone="clay"
        icon={<Icon name="gavel" />}
        art={art}
        artSize="sm"
        kicker={
          <>
            {t('ui.auction.title')}
            {card !== null && card.groupName !== null && <> · {card.groupName}</>}
          </>
        }
        title={card?.name ?? cellName(t, auction.cell)}
      >
        <div className="auction-top">
          <Lead seat={auction.high.seat} bid={auction.high.bid} me={me} />
          <span className="auction-stamp">{t('ui.auction.stamp')}</span>
        </div>
      </DecisionCard>
    </div>
  );
}

interface ViewProps extends AuctionCardProps {
  readonly state: State;
  readonly config: Config;
  readonly auction: Auction;
}

function AuctionView({
  session,
  state,
  config,
  auction,
  send,
  skin = null,
  bidsTarget = null,
  round = null,
}: ViewProps) {
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  const me = session.welcome?.seat ?? null;
  const cash = state.seats.find((s) => s.seat === me)?.cash ?? 0;
  // Scenario audit r3 group 2 M-1 (D480): a liquidation auction names whose property it is (public state).
  // A surrendered seat's lots are liquidated too; those keep the plain line rather than say «Банкрутство».
  const proceeds = auction.proceedsTo;
  const bankruptSeat =
    proceeds.kind === 'liquidation' &&
    state.seats.find((s) => s.seat === proceeds.debtor)?.status === 'bankrupt'
      ? proceeds.debtor
      : null;
  // Postponed Low (scenario audit r4 group 2 L-2, З422): a surrendered seat's lots say «Здача», not «Майно банкрута».
  const surrenderSeat =
    proceeds.kind === 'liquidation' &&
    state.seats.find((s) => s.seat === proceeds.debtor)?.status === 'surrendered'
      ? proceeds.debtor
      : null;
  /**
   * Only the auctioneer gets `passed` in the projection, so the card remembers its own pass: a pass is final and is
   * rejected only when the seat had passed already (or the auction closed, which unmounts the card).
   */
  const [passed, setPassed] = useState(false);
  const role = passed ? ({ kind: 'passed' } as const) : auctionRole(auction, config, me, cash);
  const high = auction.high;
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [lastBid, setLastBid] = useState<number | null>(null);
  const [late, setLate] = useState(false);
  const [guardFrom, setGuardFrom] = useState(() => performance.now());
  const timersAt = useReceivedAt(session.timers);

  useEffect(() => setSentAt(null), [state.seq, session.lastRejection]);
  // «Ставка не встигла» (§6.5): the room rejected this card's last bid, e.g. it was outbid or the time ran out.
  useEffect(() => {
    if (session.lastRejection !== null && lastBid !== null) setLate(true);
    setLastBid(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [session.lastRejection]);
  useEffect(() => {
    if (!late) return;
    const id = window.setTimeout(() => setLate(false), 3000);
    return () => window.clearTimeout(id);
  }, [late]);
  useEffect(() => setGuardFrom(performance.now()), [high?.bid, high?.seat]);
  // G7 (game feel M4): the card shakes once when someone outbids the viewer.
  const [shake, setShake] = useState(false);
  const prevHigh = useRef(high);
  useEffect(() => {
    const was = prevHigh.current;
    prevHigh.current = high;
    if (was !== null && me !== null && was.seat === me && high !== null && high.seat !== me) {
      setShake(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [high?.bid, high?.seat]);
  useEffect(() => {
    if (!shake) return;
    const id = window.setTimeout(() => setShake(false), OUTBID_MS);
    return () => window.clearTimeout(id);
  }, [shake]);

  // Spec §25 З40 (scenario audit r1 group 7 M4): an auction the player can bid in takes free focus to its heading, so
  // «Пас» and the bids are the next Tab stops. Never a bid itself (a reflex Enter must not spend money), never from a
  // player who is typing or reading elsewhere (focusIfFree), never while the card waits in the phone's queue.
  // Once per auction: being outbid later does not move focus again.
  const heading = useRef<HTMLSpanElement>(null);
  const focused = useRef(false);
  // З1000: the card of everyone round the device is for bidding whoever holds it.
  const bidder = role.kind === 'bidder' || round !== null;
  useEffect(() => {
    if (!bidder || focused.current) return;
    const id = requestAnimationFrame(() => {
      const el = heading.current;
      if (el === null || el.closest('[data-queued]') !== null) return;
      focused.current = true;
      focusIfFree(document, el);
    });
    return () => cancelAnimationFrame(id);
  }, [bidder]);

  // A rival's bid replaces the bid buttons (new amounts): one under keyboard focus goes, and focus would fall to the
  // page. It comes back to the heading instead, never to another bid (З40: a reflex Enter must not spend money).
  const bidFocused = useRef(false);
  const amounts = (role.kind === 'bidder' ? role.bids : []).map((b) => b.amount).join(',');
  // Layout effect: in the same task as the commit, so nothing sees focus on the page in between.
  useLayoutEffect(() => {
    if (!bidFocused.current || document.activeElement !== document.body) return;
    bidFocused.current = false;
    const el = heading.current;
    if (el !== null && el.closest('[data-queued]') === null) el.focus();
  }, [amounts]);

  const busy = sentAt !== null && sentAt === state.seq;
  const act = (action: ClientIntent): boolean => {
    if (busy) return false;
    setSentAt(state.seq);
    send(action);
    return true;
  };
  const deadline = session.timers?.deadlines.find((d) => d.scope === 'auction');
  const amount = (n: number): string => formatAmount(locale, n);
  const bidders = stillIn(auction);

  // S3 (plan screen «Аукціон»): a decision card v2 in the group colour, «Аукціон · group» as the heading chip over the
  // cell's name and its building; the high bid large under the leader's portrait, the auctioneer's view of who is still
  // in, then the bid row with «Пас» on the far edge.
  const card = buyCardModel(config, auction.cell, skin, locale);
  const art = useSkinArtUrl(card?.art);
  const group =
    card === null ? undefined : card.group === null ? 'infra' : card.group.toLowerCase();
  const nick = (seat: number): string => (seat === me ? t('ui.hud.you') : seatName(seat));
  const gathered = role.kind === 'bidder' ? groupAfter(state, config, auction.cell, me) : null;
  const options = role.kind === 'bidder' ? role.bids : [];
  const bids = (
    <div
      className={bidsTarget === null ? 'auction-bids' : 'auction-bids docked'}
      role="group"
      aria-label={t('ui.auction.title')}
      onFocus={() => {
        bidFocused.current = true;
      }}
      onBlur={(e) => {
        // A button that goes under focus keeps the flag (not every browser fires this blur); the layout effect above
        // brings focus back. A real move away (another control, a click outside) clears it.
        if (e.target.isConnected) bidFocused.current = false;
      }}
    >
      {options.map((b) => (
        <button
          key={b.amount}
          type="button"
          className={
            b.step === null
              ? 'rl-cta rl-cta-md'
              : bidsTarget === null
                ? 'bid'
                : 'rl-cta rl-cta-md bid'
          }
          aria-disabled={busy || !b.enabled}
          aria-label={
            // З770, WCAG 2.5.3: what the button does, then the words on it.
            b.step === null
              ? undefined
              : `${t('ui.auction.stepA11y', { amount: amount(b.amount) })} · ${t('ui.auction.step', { amount: amount(b.step) })} ${t('ui.auction.stepTotal', { amount: amount(b.amount) })}`
          }
          aria-describedby={b.noCash ? 'auction-no-cash' : undefined}
          data-amount={b.amount}
          onClick={() => {
            if (!b.enabled) return;
            if (act({ type: 'BID', amount: b.amount, expectedHigh: high?.bid ?? null })) {
              setLastBid(b.amount);
            }
          }}
        >
          {b.step === null ? (
            t('ui.auction.start', { amount: amount(b.amount) })
          ) : (
            <>
              {t('ui.auction.step', { amount: amount(b.step) })}{' '}
              <small>{t('ui.auction.stepTotal', { amount: amount(b.amount) })}</small>
            </>
          )}
        </button>
      ))}
    </div>
  );
  const noCash = options.some((b) => b.noCash) && (
    <span id="auction-no-cash" className="hint">
      {t('ui.auction.noCash')}
    </span>
  );
  const pass = (
    <button
      type="button"
      className="secondary far pass"
      aria-disabled={busy}
      onClick={() => {
        if (busy || performance.now() - guardFrom < PASS_GUARD_MS) return;
        setPassed(true);
        act({ type: 'AUCTION_PASS' });
      }}
    >
      {t('ui.auction.pass')}
    </button>
  );
  return (
    <DecisionCard
      className={`auction-card${shake ? ' outbid' : ''}`}
      testId="auction"
      label={t('ui.auction.title')}
      group={group}
      tone="clay"
      icon={<Icon name="gavel" />}
      art={art}
      artSize="sm"
      kicker={
        <span role="heading" aria-level={2} id="auction-title" ref={heading} tabIndex={-1}>
          {t('ui.auction.title')}
          {card !== null && card.groupName !== null && <> · {card.groupName}</>}
        </span>
      }
      title={card?.name ?? cellName(t, auction.cell)}
      foot={
        me === null ? undefined : (
          <>
            {role.kind === 'bidder' && bidsTarget !== null && pass}
            <span className="cash">{t('ui.auction.cash', { amount: amount(cash) })}</span>
          </>
        )
      }
    >
      <div className="auction-top">
        {high !== null ? (
          <Lead seat={high.seat} bid={high.bid} me={me} />
        ) : (
          card !== null && (
            <p className="meta">{t('ui.auction.nominal', { amount: amount(card.price) })}</p>
          )
        )}
        {deadline !== undefined && (
          <TimerRing msLeft={deadline.msLeft} receivedAt={timersAt} sound="tick" />
        )}
      </div>
      {high !== null && (
        // The whole bid as one sentence for screen readers; the card shows it as portrait, name and amount.
        <p className="auction-high visually-hidden" aria-live="polite" data-testid="auction-high">
          {t('ui.auction.high', {
            amount: amount(high.bid),
            nick: seatName(high.seat),
          })}
        </p>
      )}
      {auction.maxBid !== null && (
        <p className="hint">
          {t('ui.auction.cap', { amount: amount(auction.maxBid) })} · {t('ui.auction.ownerOut')}
        </p>
      )}
      {/* Clarity audit r1 H3: why there is an auction in someone else's turn, and when money moves. */}
      {/* З1000: round one table everyone saw it was not bought; the card needs the room for the names. */}
      {(round === null || auction.reason === 'cardTrade' || auction.reason === 'liquidation') && (
        <p className="auction-why" data-testid="auction-why">
          {auction.reason === 'cardTrade' && auction.seller !== undefined
            ? t('ui.auction.why.cardTrade', { nick: nick(auction.seller) })
            : auction.reason === 'liquidation'
              ? bankruptSeat !== null
                ? // Clarity audit r4 L6 (spec §25 З421): one's own property is not «Банкрутство: Ти».
                  bankruptSeat === me
                  ? t('ui.auction.why.liquidationOwn')
                  : t('ui.auction.why.liquidationOf', { nick: nick(bankruptSeat) })
                : surrenderSeat !== null
                  ? surrenderSeat === me
                    ? t('ui.auction.why.surrenderOwn')
                    : t('ui.auction.why.surrenderOf', { nick: nick(surrenderSeat) })
                  : t('ui.auction.why.liquidation')
              : t('ui.auction.why.free')}
        </p>
      )}
      {/* UI re-audit r6 personas M1 (D501): a newcomer did not see that the lot completes their group. */}
      {gathered !== null && (
        <p className="hint group-after" data-testid="auction-group-after">
          {t('ui.buy.groupAfter', {
            'group.name': card?.groupName ?? gathered.group,
            n: String(gathered.n),
            total: String(gathered.total),
          })}
        </p>
      )}
      <CardHint hint={session.hint} concept="L02" cardKey={`auction:${auction.cell}`} />
      {late && <p className="hint late">{t('ui.auction.late')}</p>}
      {bidders !== null && (
        <ul className="auction-bidders" data-testid="auction-bidders">
          {auction.eligible.map((s) => {
            const state =
              high?.seat === s ? 'leader' : bidders.includes(s) ? 'in' : ('passed' as const);
            return (
              <li key={s} className={state}>
                <SeatPortrait seat={s} size="sm" />
                <span className="nick">{nick(s)}</span>
                <span className="state">{t(`ui.auction.state.${state}`)}</span>
              </li>
            );
          })}
        </ul>
      )}
      {round !== null && (
        <TableBids
          state={state}
          config={config}
          auction={auction}
          round={round}
          dock={bidsTarget}
        />
      )}
      {role.kind === 'leader' && (
        <p className="status leader">
          <Icon name="crown" />
          {t('ui.auction.leader')}
        </p>
      )}
      {role.kind === 'passed' && (
        <p className="status passed" data-testid="auction-passed">
          {t('ui.auction.passedWait')}
        </p>
      )}
      {role.kind === 'bidder' && (
        <p className="meta auction-steps" data-testid="auction-steps">
          {t('ui.auction.steps', {
            steps: config.auction.stepsBp.map((bp) => `+${bpPercent(locale, bp)}`).join(' · '),
            amount: amount(auction.nominal),
          })}
        </p>
      )}
      {/* Clarity audit r2 match L5: what the end of the timer does, once there is a bid to win. */}
      {high !== null && (role.kind === 'bidder' || role.kind === 'leader') && (
        <p className="meta" data-testid="auction-time-end">
          {t('ui.auction.timeEnd')}
        </p>
      )}
      {role.kind === 'bidder' && bidsTarget === null && (
        <div className="auction-row">
          {bids}
          {noCash}
          {pass}
        </div>
      )}
      {role.kind === 'bidder' && bidsTarget !== null && noCash}
      {role.kind === 'bidder' && bidsTarget !== null && createPortal(bids, bidsTarget)}
    </DecisionCard>
  );
}
