/**
 * Issue 100 `trade_result` (texts-v1 §10, D245): how each offer closed, for its sender. The source is `hint_L04` when
 * the offer asks the target of the sender's last L04 button for that button's cell, `debt` when the sender owes in
 * a debt or liquidation phase, otherwise `manual`. TRADE_ACCEPTED carries no offer id (it is public), so it closes
 * the open offer between the same two seats. Room memory only: after a restart open offers are simply not reported.
 */
import type { DomainEvent, MatchState, SeatId } from '@rollisle/engine';
import type { EventProps, HintMessage } from '@rollisle/protocol';

type Props = EventProps<'trade_result'>;
type Source = Props['source'];
type Result = Props['result'];

export interface TradeResult {
  /** The sender, who gets the event. */
  readonly seat: SeatId;
  readonly to: SeatId;
  readonly source: Source;
  readonly result: Result;
}

interface Open {
  readonly from: SeatId;
  readonly to: SeatId;
  readonly source: Source;
}

export class TradeResults {
  private readonly buttons = new Map<SeatId, { readonly target: SeatId; readonly cell: number }>();
  private readonly open = new Map<number, Open>();

  /** The hints just sent: an L04 with a button is what the next matching offer came from. */
  noteHints(sends: ReadonlyMap<SeatId, readonly HintMessage[]>): void {
    for (const [seat, hints] of sends)
      for (const h of hints) {
        if (h.concept !== 'L04' || h.params.button === null) continue;
        this.buttons.set(seat, {
          target: h.params.button.target as SeatId,
          cell: h.params.button.cell,
        });
      }
  }

  observe(after: MatchState, events: readonly DomainEvent[]): TradeResult[] {
    const out: TradeResult[] = [];
    const close = (offerId: number, result: Result): void => {
      const o = this.open.get(offerId);
      if (o === undefined) return;
      this.open.delete(offerId);
      out.push({ seat: o.from, to: o.to, source: o.source, result });
    };
    for (const e of events) {
      switch (e.type) {
        case 'TRADE_COUNTERED':
          close(e.payload.replaces, 'countered');
          this.opened(after, e.payload.offerId, e.payload.from, e.payload.to);
          break;
        case 'TRADE_OFFERED':
          this.opened(after, e.payload.offerId, e.payload.from, e.payload.to);
          break;
        case 'TRADE_REJECTED':
          close(e.payload.offerId, 'declined');
          break;
        case 'TRADE_EXPIRED':
          close(e.payload.offerId, 'expired');
          break;
        case 'TRADE_CANCELLED':
        case 'TRADE_CLOSED':
          close(e.payload.offerId, 'cancelled');
          break;
        case 'TRADE_ACCEPTED': {
          const { from, to } = e.payload;
          const id = [...this.open].find(([, o]) => o.from === from && o.to === to)?.[0];
          if (id !== undefined) close(id, 'accepted');
          break;
        }
        default:
          break;
      }
    }
    return out;
  }

  private opened(after: MatchState, offerId: number, from: SeatId, to: SeatId): void {
    const button = this.buttons.get(from);
    const asks = after.trades[offerId]?.get.cells ?? [];
    let source: Source;
    if (button !== undefined && button.target === to && asks.includes(button.cell)) {
      source = 'hint_L04';
      this.buttons.delete(from);
    } else if (after.interrupts.some((x) => x.kind !== 'auction' && x.debtor === from))
      source = 'debt';
    else source = 'manual';
    this.open.set(offerId, { from, to, source });
  }
}
