/**
 * Spec §25 З1000: one auction card for everyone round the device. The sum on top, then a button for each person: a tap
 * on a name bids that sum for them. Nobody passes one by one: «Більше ніхто» ends the bidding of all of them. Who has
 * passed is the auctioneer's to know (§16), so it opens only by their own button.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { Config, State } from '../board/model.ts';
import type { DeviceRound } from '../device/deviceLink.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button, ContextButton } from '../ui/index.ts';
import { Icon } from '../ui/icon/index.ts';
import { auctionRole, type Auction } from './auction.ts';
import { SeatPortrait } from './SeatPortrait.tsx';
import { useSeatName } from './seatNames.ts';

/** D172: right after a new high bid a late tap neither bids nor ends the auction. */
const GUARD_MS = 500;

export function TableBids({
  state,
  config,
  auction,
  round,
  dock,
}: {
  readonly state: State;
  readonly config: Config;
  readonly auction: Auction;
  readonly round: DeviceRound;
  /** The dock's hero row on a phone: «Більше ніхто» stays in reach there however many people the card holds. */
  readonly dock: HTMLElement | null;
}) {
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  const amount = (n: number): string => formatAmount(locale, n);
  const high = auction.high;
  const ask = useSyncExternalStore(round.onAsk, round.ask);
  // Passes are final: after «Більше ніхто» only the bots go on, and there is nothing to tap.
  const open = ask?.kind === 'auction' && ask.open;
  const cashOf = (seat: number): number => state.seats.find((s) => s.seat === seat)?.cash ?? 0;
  const people = round.people.filter((p) => auction.eligible.includes(p.seat));
  // Every sum the rules allow now, whoever bids it; whether a person has the money shows on their button.
  const asker = people.find((p) => p.seat !== high?.seat);
  const rich = auctionRole(auction, config, asker?.seat ?? null, Number.MAX_SAFE_INTEGER);
  const sums = rich.kind === 'bidder' ? rich.bids : [];
  const [step, setStep] = useState(0);
  const sum = sums[Math.min(step, sums.length - 1)];
  const since = useRef(performance.now());
  useEffect(() => {
    since.current = performance.now();
    setStep(0);
  }, [high?.bid, high?.seat]);
  const early = (): boolean => performance.now() - since.current < GUARD_MS;
  const [passed, setPassed] = useState<{ seat: number; by: readonly number[] } | null>(null);
  useEffect(() => setPassed(null), [state.seq]);
  const auctioneer = round.people.find(
    (p) => state.seats.find((s) => s.seat === p.seat)?.role === 'auctioneer',
  );
  const noMore = (
    <ContextButton
      data-testid="table-no-more"
      onClick={() => {
        if (!early()) round.noMoreBids();
      }}
    >
      {t('ui.tableAuction.noMore')}
    </ContextButton>
  );
  return (
    <div className="table-bids" data-testid="table-bids">
      {!open && <p role="status">{t('ui.tableAuction.bots')}</p>}
      {open && sum !== undefined && (
        <>
          <p className="hint">{t('ui.tableAuction.how')}</p>
          <div className="table-sums" role="group" aria-label={t('ui.tableAuction.sum')}>
            {sums.map((b, i) => (
              <Button
                key={b.amount}
                className="table-sum num"
                aria-pressed={b === sum}
                data-amount={b.amount}
                onClick={() => setStep(i)}
              >
                {amount(b.amount)}
              </Button>
            ))}
          </div>
        </>
      )}
      <div className="table-people" role="group" aria-label={t('ui.tableAuction.who')}>
        {people.map(({ seat }) => {
          const leads = high?.seat === seat;
          const own = auctionRole(auction, config, seat, cashOf(seat));
          const can =
            open &&
            sum !== undefined &&
            own.kind === 'bidder' &&
            own.bids.some((b) => b.amount === sum.amount && b.enabled);
          return (
            <Button
              key={seat}
              className="table-person"
              data-testid="table-bid"
              data-seat={seat}
              aria-disabled={!can}
              onClick={() => {
                if (can && !early()) round.bid(seat, sum.amount, high?.bid ?? null);
              }}
            >
              <SeatPortrait seat={seat} size="sm" />
              <span className="nick">{seatName(seat)}</span>
              <small className="num">
                {leads ? (
                  <>
                    <Icon name="crown" size={14} /> {t('ui.auction.state.leader')}
                  </>
                ) : (
                  amount(cashOf(seat))
                )}
              </small>
            </Button>
          );
        })}
      </div>
      <div className="table-end">
        {open && (dock === null ? noMore : createPortal(noMore, dock))}
        {auctioneer !== undefined && (
          <Button
            variant="text"
            data-testid="table-passed-open"
            aria-expanded={passed !== null}
            onClick={() => {
              const by = passed === null ? round.passedFor(auctioneer.seat) : null;
              setPassed(by === null ? null : { seat: auctioneer.seat, by });
            }}
          >
            {t('ui.tableAuction.passed', { name: seatName(auctioneer.seat) })}
          </Button>
        )}
      </div>
      {passed !== null && (
        <p className="hint" data-testid="table-passed">
          {passed.by.length === 0
            ? t('ui.tableAuction.nobodyPassed')
            : passed.by.map((s) => seatName(s)).join(', ')}
        </p>
      )}
    </div>
  );
}
