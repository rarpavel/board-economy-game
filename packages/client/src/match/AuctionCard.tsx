/**
 * Auction card (ux-spec-v2 §6.5, #52): the high bid and leader in large text, bids in one row
 * («Почати з 95 · +10 · +19 · +48» for a nominal of 190), «Пас» on the far edge with a 500 ms guard (D172), the
 * leader sees «Ти лідер», «Торги на площі» shows its cap and «Власник не ставить». The auctioneer sees who is still
 * bidding (§7). Bids carry `expectedHigh`, so a bid that lost a race is rejected, never misapplied.
 */
import { useEffect, useState } from 'react';
import type { ClientIntent } from '@rollisle/protocol';
import type { SkinManifest } from '@rollisle/skins';
import { playerOfSeat, type Config, type State } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { RoomSession } from '../net/session.ts';
import { activeAuction, auctionRole, stillIn, type Auction } from './auction.ts';
import { CardHint } from './CardHint.tsx';
import { TimerRing } from './TimerRing.tsx';
import { buyCardModel } from './buyCard.ts';
import { cellName } from './CardPanel.tsx';
import { groupTone } from '../ui/index.ts';

/** D172: «Пас» ignores taps for this long after the card or the high bid changes. */
export const PASS_GUARD_MS = 500;

export interface AuctionCardProps {
  readonly session: RoomSession;
  readonly send: (action: ClientIntent) => void;
  /** Skin pack for the cell and group names (#84); null until it loads. */
  readonly skin?: SkinManifest | null;
}

export function AuctionCard({ session, send, skin = null }: AuctionCardProps) {
  const state = session.state;
  const config = session.welcome?.config ?? null;
  const auction = state === null ? null : activeAuction(state);
  if (state === null || config === null || auction === null) return null;
  return (
    <AuctionView
      key={`${auction.cell}:${auction.reason}`}
      session={session}
      state={state}
      config={config}
      auction={auction}
      send={send}
      skin={skin}
    />
  );
}

interface ViewProps extends AuctionCardProps {
  readonly state: State;
  readonly config: Config;
  readonly auction: Auction;
}

function AuctionView({ session, state, config, auction, send, skin = null }: ViewProps) {
  const { t, locale } = useI18n();
  const me = session.welcome?.seat ?? null;
  const cash = state.seats.find((s) => s.seat === me)?.cash ?? 0;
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
  const [timersAt, setTimersAt] = useState(() => performance.now());

  useEffect(() => setSentAt(null), [state.seq, session.lastRejection]);
  // «Ставка не встигла» (§6.5): the room rejected this card's last bid, e.g. it was outbid or the time ran out.
  useEffect(() => {
    if (session.lastRejection !== null && lastBid !== null) setLate(true);
    setLastBid(null);
  }, [session.lastRejection]);
  useEffect(() => {
    if (!late) return;
    const id = window.setTimeout(() => setLate(false), 3000);
    return () => window.clearTimeout(id);
  }, [late]);
  useEffect(() => setGuardFrom(performance.now()), [high?.bid, high?.seat]);
  useEffect(() => setTimersAt(performance.now()), [session.timers]);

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

  // #92 part c (mockup M05s): group badge «Аукціон · group», the cell's name, nominal price, then the bid rows.
  const card = buyCardModel(config, auction.cell, skin, locale);
  const tone = groupTone(card?.group === null ? 'infra' : card?.group.toLowerCase());
  return (
    <section
      className="rl-card auction-card"
      style={tone === undefined ? undefined : { borderColor: tone }}
      aria-labelledby="auction-title"
      data-testid="auction"
      data-cell={auction.cell}
    >
      <header>
        <h2
          id="auction-title"
          className="rl-grp"
          style={tone === undefined ? undefined : { background: tone }}
        >
          {t('ui.auction.title')}
          {card !== null && card.groupName !== null && <> · {card.groupName}</>}
        </h2>
        {deadline !== undefined && (
          <TimerRing msLeft={deadline.msLeft} receivedAt={timersAt} sound="tick" />
        )}
      </header>
      <h3>{card?.name ?? cellName(t, auction.cell)}</h3>
      {card !== null && (
        <p className="meta">{t('ui.auction.nominal', { amount: amount(card.price) })}</p>
      )}
      {auction.maxBid !== null && (
        <p className="hint">
          {t('ui.auction.cap', { amount: amount(auction.maxBid) })} · {t('ui.auction.ownerOut')}
        </p>
      )}
      {high !== null && (
        <p className="auction-high" aria-live="polite" data-testid="auction-high">
          {t('ui.auction.high', {
            amount: amount(high.bid),
            nick: String(playerOfSeat(high.seat)),
          })}
        </p>
      )}
      <CardHint hint={session.hint} concept="L02" cardKey={`auction:${auction.cell}`} />
      {late && <p className="hint">{t('ui.auction.late')}</p>}
      {bidders !== null && (
        <ul className="auction-bidders" data-testid="auction-bidders">
          {bidders.map((s) => (
            <li key={s}>
              {playerOfSeat(s)} · {t('ui.auction.stillIn')}
            </li>
          ))}
        </ul>
      )}
      {role.kind === 'leader' && <p className="status">{t('ui.auction.leader')}</p>}
      {me !== null && <p className="meta">{t('ui.auction.cash', { amount: amount(cash) })}</p>}
      {role.kind === 'bidder' && (
        <div className="auction-row">
          <div className="auction-bids">
            {role.bids.map((b) => (
              <button
                key={b.amount}
                type="button"
                className={b.step === null ? 'primary' : undefined}
                aria-disabled={busy || !b.enabled}
                aria-describedby={b.noCash ? 'auction-no-cash' : undefined}
                data-amount={b.amount}
                onClick={() => {
                  if (!b.enabled) return;
                  if (act({ type: 'BID', amount: b.amount, expectedHigh: high?.bid ?? null })) {
                    setLastBid(b.amount);
                  }
                }}
              >
                {b.step === null
                  ? t('ui.auction.start', { amount: amount(b.amount) })
                  : t('ui.auction.step', { amount: amount(b.step) })}
              </button>
            ))}
          </div>
          {role.bids.some((b) => b.noCash) && (
            <span id="auction-no-cash" className="hint">
              {t('ui.auction.noCash')}
            </span>
          )}
          <button
            type="button"
            className="secondary far"
            aria-disabled={busy}
            onClick={() => {
              if (busy || performance.now() - guardFrom < PASS_GUARD_MS) return;
              setPassed(true);
              act({ type: 'AUCTION_PASS' });
            }}
          >
            {t('ui.auction.pass')}
          </button>
        </div>
      )}
    </section>
  );
}
