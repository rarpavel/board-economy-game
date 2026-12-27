/**
 * Context button of the turn (ux-spec-v2 §6.3–6.4, #51): role pick from the two offered roles, roll, buy or auction,
 * end turn, with the server deadline as a ring. What is enabled comes from the server state only (Z23); a sent
 * action disables the bar until the state moves on or the room rejects it.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SkinManifest } from '@rollisle/skins';
import type { ClientIntent } from '@rollisle/protocol';
import type { Config, State } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useSeatName } from './seatNames.ts';
import type { RoomSession } from '../net/session.ts';
import { roleValues, type RoleId } from './roleText.ts';
import { TimerRing } from './TimerRing.tsx';
import { RolePick, startOrder } from './RolePick.tsx';
import { BuyCard } from './BuyCard.tsx';
import { CardHint } from './CardHint.tsx';
import { Button } from '../ui/index.ts';
import { DecisionCard } from '../ui/hud/index.ts';
import { buyCardModel, type BuyCardModel } from './buyCard.ts';
import { groupAfter } from './groupAfter.ts';
import { cellName } from './CardPanel.tsx';
import { nominalOf } from './trade.ts';
import { activeDebt, endTurnReason } from './manage.ts';
import { Icon } from '../ui/icon/index.ts';
import { focusFreeWhenShown } from '../plan/matchKeys.ts';
import './turn.css';
import { useReceivedAt } from './useReceivedAt.ts';
import { requestHintAction } from './hintAction.ts';

export function cellPrice(config: Config, cell: number): number | null {
  const def = config.board[cell];
  if (def?.kind === 'property') return config.groups[def.group]?.price ?? null;
  if (def?.kind === 'infra') return config.infra.price;
  return null;
}

/** Cells the seat owns, in board order (D53: the start object is dealt before the role pick). */
export function ownedCells(state: State, seat: number | null): readonly number[] {
  if (seat === null) return [];
  return state.cells.flatMap((cell, i) => (cell.owner === seat ? [i] : []));
}

/** What the bar offers the viewer now. */
export type Offer =
  | { readonly kind: 'pickRole'; readonly roles: readonly [RoleId, RoleId] }
  | { readonly kind: 'waitRoles' }
  | { readonly kind: 'roll'; readonly again: boolean }
  | {
      readonly kind: 'jail';
      readonly attempt: number;
      readonly max: number;
      readonly canPay: boolean;
      readonly hasPass: boolean;
    }
  | { readonly kind: 'buy'; readonly cell: number; readonly price: number; readonly short: number }
  | { readonly kind: 'end' }
  | { readonly kind: 'otherTurn'; readonly seat: number }
  | { readonly kind: 'none' };

export function offerFor(state: State, config: Config, me: number | null): Offer {
  if (state.status === 'rolePick') {
    const seat = me as 0 | 1 | 2 | 3 | 4 | null;
    const offers = seat === null ? undefined : state.rolePick?.offers[seat];
    const picked = seat === null ? undefined : state.rolePick?.picks[seat];
    return offers !== undefined && (picked === undefined || picked === null)
      ? { kind: 'pickRole', roles: offers }
      : { kind: 'waitRoles' };
  }
  const turn = state.turn;
  if (state.status !== 'playing' || turn === null) return { kind: 'none' };
  if (turn.seat !== me) return { kind: 'otherTurn', seat: turn.seat };
  // Auctions, debts and liquidation have their own cards (#52, #54).
  if (state.interrupts.length > 0 || state.cardChoice !== null) return { kind: 'none' };
  const mine = state.seats.find((s) => s.seat === me);
  // «Затримка» (ux-spec-v2 §6.6): roll for a double, pay, or use a pass; after paying a plain roll.
  if (turn.phase === 'preRoll' && (mine?.jail ?? null) !== null) {
    return {
      kind: 'jail',
      attempt: (mine?.jail?.turnsServed ?? 0) + 1,
      max: config.jailMaxTurns,
      canPay: (mine?.cash ?? 0) >= config.jailFine,
      hasPass: mine?.jailPasses === 1,
    };
  }
  if (turn.phase === 'preRoll') return { kind: 'roll', again: turn.rollsThisTurn > 0 };
  if (turn.phase === 'awaitBuy') {
    const cell = state.seats.find((s) => s.seat === me)?.position ?? 0;
    const cash = state.seats.find((s) => s.seat === me)?.cash ?? 0;
    const price = cellPrice(config, cell) ?? 0;
    return { kind: 'buy', cell, price, short: Math.max(0, price - cash) };
  }
  if (turn.phase === 'postRoll') {
    return turn.pendingExtraRoll ? { kind: 'roll', again: true } : { kind: 'end' };
  }
  return { kind: 'none' };
}

export interface ActionBarProps {
  readonly session: RoomSession;
  readonly send: (action: ClientIntent) => void;
  /** Skin pack for cell and group names (#84); null until it loads. */
  readonly skin?: SkinManifest | null;
  /** «Перша гра» (#95 decisions 2 and 5): the role card instead of the role pick, the goal card on the first roll. */
  readonly firstGame?: boolean;
  /**
   * Round 2 fix C1: `session.state` is the picture before the board's play, newer than it waits; its buttons stay
   * disabled and the deadline ring hides until the board has played the newest state.
   */
  readonly held?: boolean;
  /** Re-audit game feel M7: the held picture is going out; its card and buttons fade down. */
  readonly leaving?: boolean;
  /** Clarity audit r4 M7 (D496): a trade draft is open; «Кинути» is secondary so a slip off «Надіслати» is unlikely. */
  readonly tradeDraft?: boolean;
  /** Counts the goal card as read (analytics CardSeen), drawn inside that card. */
  readonly goalSeen?: ReactNode;
}

/** The first game's own card over the main button, if any. */
export function firstGameCard(
  state: State,
  offer: Offer,
  firstGame: boolean,
): 'role' | 'goal' | null {
  if (!firstGame) return null;
  if (offer.kind === 'pickRole' || offer.kind === 'waitRoles') return 'role';
  if (offer.kind === 'roll' && !offer.again && state.round === 1) return 'goal';
  return null;
}

/** The buy buttons sit inside the buy card (#92 part c); a cell without a card model keeps them bare. */
function BuyFrame({
  model,
  after,
  note,
  children,
}: {
  model: BuyCardModel | null;
  after: number | null;
  note: ReactNode;
  children: ReactNode;
}) {
  return model === null ? (
    <>
      {note}
      {children}
    </>
  ) : (
    <BuyCard model={model} after={after} note={note} takeFocus>
      {children}
    </BuyCard>
  );
}

export function ActionBar({
  session,
  send,
  skin = null,
  firstGame = false,
  held = false,
  leaving = false,
  tradeDraft = false,
  goalSeen = null,
}: ActionBarProps) {
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  const state = session.state;
  const config = session.welcome?.config ?? null;
  const me = session.welcome?.seat ?? null;
  const [sentAt, setSentAt] = useState<number | null>(null);
  /** The state seq whose «Завершити хід» the room ends by itself (D114); it stays hidden while the board plays on. */
  const [autoSeq, setAutoSeq] = useState<number | null>(null);
  /** The turn whose «Завершити хід» step the player has already seen with the board at rest. */
  const [endTurn, setEndTurn] = useState<number | null>(null);
  const timersAt = useReceivedAt(session.timers);
  /** The turn whose «Завершити хід» has already taken free focus (scenario audit r3 group 7 M-4). */
  const endFocused = useRef<number | null>(null);

  // A new state or a rejection gives the bar back.
  useEffect(() => setSentAt(null), [state?.seq, session.lastRejection]);

  if (state === null || config === null) return null;
  const offer = offerFor(state, config, me);
  const own = firstGameCard(state, offer, firstGame);
  const busy = held || (sentAt !== null && sentAt === state.seq);
  const buyGroup = offer.kind === 'buy' ? groupAfter(state, config, offer.cell, me) : null;
  // Hand-built states (tests) may carry no trades.
  const trading =
    tradeDraft ||
    Object.values((state.trades as State['trades'] | undefined) ?? {}).some((o) => o.from === me);
  const act = (action: ClientIntent): void => {
    if (busy) return;
    setSentAt(state.seq);
    send(action);
  };
  // A deadline for everyone (role pick) has no seat.
  const deadline =
    session.timers?.deadlines.find((d) => d.seat === me) ??
    session.timers?.deadlines.find((d) => d.seat === null);
  /**
   * D266: with nothing left to do after the roll the room ends the turn by itself (D114), so there is no «Завершити хід»
   * to press. Until the timers of this state arrive it is not known yet, and the button waits rather than flash.
   */
  const debtNow = activeDebt(state);
  const watchDebt = debtNow !== null && debtNow.debtor !== me ? debtNow : null;
  const debtDeadline =
    watchDebt === null
      ? undefined
      : session.timers?.deadlines.find((d) => d.scope === 'debt' && d.seat === watchDebt.debtor);
  const timersBehind = session.timers === null || session.timers.seq < state.seq;
  const autoNow = offer.kind === 'end' && !timersBehind && deadline?.auto === true;
  if (autoNow && autoSeq !== state.seq) setAutoSeq(state.seq);
  const turnId = state.turn?.turnId;
  if (offer.kind === 'end' && !held && turnId !== undefined && endTurn !== turnId) {
    setEndTurn(turnId);
  }
  /**
   * Re-audit r5 u2 L1, u4 L2: a build (or another step) at «Завершити хід» lets the room end the turn by itself while the
   * board still grows the levels. The player has already seen this turn's end step, so the line shows at once and the
   * action zone does not empty; after a roll it still waits for the board (the landing comes first). Likewise
   * «Завершити хід» first shows with the board at rest: on a very slow device the held picture can be drawn when the
   * timers are already the next state's, and the button flashed for ~0.9 s before the turn moved on (island r4 L1).
   */
  const seenEnd = turnId !== undefined && endTurn === turnId;
  const showEnd =
    offer.kind === 'end' &&
    !timersBehind &&
    !autoNow &&
    autoSeq !== state.seq &&
    (!held || seenEnd);
  /**
   * Re-audit r4 u3 H1: the room ends this turn by itself; a quiet line with a fill to the deadline says so, once the
   * board has played the turn (no button: D266).
   */
  const autoLeftMs =
    autoNow && (!held || seenEnd) && deadline !== undefined
      ? Math.max(0, deadline.msLeft - (performance.now() - timersAt))
      : null;
  /**
   * Re-audit r4 u2 M1: after the room has ended the turn the board still plays the next one on the held picture; the
   * line stays, filled, so the action zone does not empty and the card slot does not jump.
   */
  const autoEnded = offer.kind === 'end' && autoSeq === state.seq && !autoNow;
  const endWhy = showEnd && me !== null ? endTurnReason(state, config, me) : null;

  return (
    <section
      className="action-bar"
      aria-live="polite"
      aria-busy={held || undefined}
      data-leaving={leaving || undefined}
      data-testid="action-bar"
    >
      {deadline !== undefined &&
        !held &&
        deadline.scope !== 'auction' &&
        offer.kind !== 'otherTurn' &&
        offer.kind !== 'pickRole' &&
        offer.kind !== 'waitRoles' &&
        offer.kind !== 'none' &&
        deadline.auto !== true &&
        own === null && (
          <TimerRing
            msLeft={deadline.msLeft}
            receivedAt={timersAt}
            sound="warn"
            label={t(deadline.scope === 'awaitBuy' ? 'ui.timer.buy' : 'ui.timer.turn')}
          />
        )}
      {own === 'role' && (
        // The room picks the Builder for the newcomer itself (#95 decision 2): nothing to choose here.
        <DecisionCard
          className="rl-card"
          testId="first-role"
          tone="honey"
          icon={<Icon name="star" />}
          label={t('onb.first.role', roleValues(config, 'builder', locale, t))}
          title={t('onb.first.role', roleValues(config, 'builder', locale, t))}
        />
      )}
      {own === 'goal' && (
        <DecisionCard
          className="rl-card"
          testId="goal-card"
          tone="honey"
          icon={<Icon name="flag" />}
          label={t('ui.goal.title')}
          title={t('ui.goal.title')}
        >
          {goalSeen}
          <p>{t('ui.goal.text', { limit: config.limitMin })}</p>
          {/* Re-audit r5 u3 L4: the role card stood only ~2.7 s before this one (the bots pick fast), too short for
              the Builder's discount; it is said again here, under the goal. */}
          <p className="meta" data-testid="goal-role">
            {t('onb.first.role', roleValues(config, 'builder', locale, t))}
          </p>
          <div className="card-actions">
            <Button variant="primary" aria-disabled={busy} onClick={() => act({ type: 'ROLL' })}>
              {t('ui.goal.roll')}
            </Button>
          </div>
        </DecisionCard>
      )}
      {own === null && offer.kind === 'pickRole' && (
        <RolePick
          roles={offer.roles}
          config={config}
          busy={busy}
          newcomerRoom={session.newcomerRoom}
          skin={skin}
          deadline={
            deadline === undefined ? null : { msLeft: deadline.msLeft, receivedAt: timersAt }
          }
          holdings={ownedCells(state, me).map(
            (c) =>
              `${cellName(t, c, skin, locale)} · ${formatAmount(locale, nominalOf(config, c) ?? 0)}`,
          )}
          order={startOrder(config, me, state.seats.length)}
          onPick={(role) => act({ type: 'PICK_ROLE', role })}
        />
      )}
      {own === null && offer.kind === 'waitRoles' && (
        <p className="status">{t('ui.role.waiting')}</p>
      )}
      {watchDebt !== null ? (
        // Scenario audit r3 group 2 H-1 (D448): while someone raises money, everyone else reads who owes whom, how
        // much and the time left, instead of a bare «Хід: Соня» for up to a minute. All of it is public state.
        <div className="status debt-watch" data-testid="debt-watch">
          <p>
            {t('ui.debt.watch', {
              nick: seatName(watchDebt.debtor),
              amount: formatAmount(locale, watchDebt.amount),
              to:
                watchDebt.creditor.kind === 'bank'
                  ? t('ui.debt.bank')
                  : watchDebt.creditor.seat === me
                    ? t('ui.debt.watchYou')
                    : seatName(watchDebt.creditor.seat),
            })}
          </p>
          <p className="hint">{t('ui.debt.watchHint')}</p>
          {debtDeadline !== undefined && (
            <TimerRing
              msLeft={debtDeadline.msLeft}
              receivedAt={timersAt}
              label={t('ui.timer.debt')}
            />
          )}
        </div>
      ) : (
        offer.kind === 'otherTurn' && (
          <p className="status">{t('ui.turn.other', { nick: seatName(offer.seat) })}</p>
        )
      )}
      {own === null && offer.kind === 'roll' && (
        <Button
          // Clarity audit r4 M7 (D496): while the player's own trade draft or offer is open, «Кинути» (it moves on and
          // closes the draft) is secondary, so it does not read as the next step after «Надіслати».
          variant={trading ? 'secondary' : 'primary'}
          // UI redesign G2: the first roll of the own turn flies in and breathes until pressed (match/turn.css). The class
          // also marks the first roll for the sideways slot queue (slotQueue.ts), so it stays while trading; turn.css
          // keeps the secondary one still.
          className={offer.again ? undefined : 'turn-go'}
          aria-disabled={busy}
          // Re-audit r5 u3 L5: held after the roll (the board plays it) it stays pressed down, not greyed out: a newer
          // state is there, so the roll is under way.
          data-sent={busy || undefined}
          onClick={() => act({ type: 'ROLL' })}
        >
          {offer.again ? t('ui.turn.rollAgain') : t('ui.turn.roll')}
        </Button>
      )}
      {offer.kind === 'jail' && (
        <DecisionCard
          className="rl-card"
          testId="jail-card"
          tone="clay"
          icon={<Icon name="lock" />}
          label={t('ui.jail.title', { 'term.jail': t('term.jail') })}
          kicker={t('ui.jail.attempt', { n: String(offer.attempt), max: String(offer.max) })}
          // Scenario audit r3 group 7 L-2: «Твій хід» puts free focus here (focusMainOnTurn), before «Сплатити».
          title={<span tabIndex={-1}>{t('ui.jail.title', { 'term.jail': t('term.jail') })}</span>}
        >
          <div className="card-actions jail-actions">
            <button
              type="button"
              className="chip"
              aria-disabled={busy || !offer.canPay}
              onClick={() => offer.canPay && act({ type: 'JAIL_PAY' })}
            >
              {t('ui.jail.pay', { 'rules.jailFine': formatAmount(locale, config.jailFine) })}
            </button>
            {offer.hasPass && (
              <button
                type="button"
                className="chip"
                aria-disabled={busy}
                onClick={() => act({ type: 'JAIL_USE_PASS' })}
              >
                {t('term.pass')}
              </button>
            )}
            <Button
              variant="primary"
              aria-disabled={busy}
              aria-describedby={offer.attempt >= offer.max ? 'jail-last' : undefined}
              onClick={() => act({ type: 'ROLL' })}
            >
              {t('ui.jail.roll')}
            </Button>
          </div>
          {offer.attempt >= offer.max ? (
            <span id="jail-last" className="hint">
              {t('ui.jail.last', { 'rules.jailFine': formatAmount(locale, config.jailFine) })}
            </span>
          ) : (
            // Clarity audit r2 match M6: what paying does and what the last try brings, before it comes.
            // Clarity audit r3 L7 (З422): with the fine's amount.
            <span className="hint" data-testid="jail-how">
              {t('ui.jail.how', {
                max: String(offer.max),
                'rules.jailFine': formatAmount(locale, config.jailFine),
              })}
            </span>
          )}
        </DecisionCard>
      )}
      {offer.kind === 'buy' && (
        <BuyFrame
          model={buyCardModel(config, offer.cell, skin, locale)}
          after={
            offer.short > 0
              ? null
              : (state.seats.find((s) => s.seat === me)?.cash ?? offer.price) - offer.price
          }
          note={
            <>
              {/* UI re-audit r6 personas M1 (D501): how much of the group the purchase makes. */}
              {buyGroup !== null && (
                <p className="hint group-after" data-testid="buy-group-after">
                  {t('ui.buy.groupAfter', {
                    'group.name':
                      buyCardModel(config, offer.cell, skin, locale)?.groupName ?? buyGroup.group,
                    n: String(buyGroup.n),
                    total: String(buyGroup.total),
                  })}
                </p>
              )}
              <CardHint hint={session.hint} concept="L01" cardKey={`buy:${offer.cell}`} />
            </>
          }
        >
          <Button
            variant="primary"
            aria-disabled={busy || offer.short > 0}
            aria-describedby={offer.short > 0 ? 'buy-short' : undefined}
            onClick={() => offer.short === 0 && act({ type: 'BUY' })}
          >
            {t('ui.turn.buy', { amount: formatAmount(locale, offer.price) })}
          </Button>
          {offer.short > 0 && (
            // Clarity audit r4 M6 (D495): the way to the missing money is a button that opens «Моє майно».
            <Button
              id="buy-short"
              className="buy-short"
              variant="secondary"
              data-testid="buy-short"
              onClick={() => requestHintAction({ kind: 'property', cell: null, from: 'card' })}
            >
              {t('ui.turn.buyShort', { amount: formatAmount(locale, offer.short) })}
            </Button>
          )}
          {/* D2: the smaller auction button sits away from «Купити». */}
          <button
            type="button"
            className="secondary far"
            aria-disabled={busy}
            aria-describedby="no-buy-why"
            onClick={() => act({ type: 'DECLINE_BUY' })}
          >
            <Icon name="gavel" />
            {t('ui.turn.toAuction')}
          </button>
          {/* Clarity audit r4 M11 (D498): «Не купувати» does not skip the cell, it starts an auction. */}
          <span id="no-buy-why" className="hint no-buy-why" data-testid="no-buy-why">
            {t('ui.turn.toAuctionWhy')}
          </span>
        </BuyFrame>
      )}
      {(autoLeftMs !== null || autoEnded) && (
        <p className="status auto-end" data-testid="auto-end">
          {t('ui.turn.autoEnd')}
          <span
            key={timersAt}
            className="auto-end-fill"
            aria-hidden="true"
            style={{ animationDuration: `${autoLeftMs ?? 0}ms` }}
          />
        </p>
      )}
      {showEnd && (
        <button
          type="button"
          // Scenario audit r3 group 7 M-4: once per turn the button takes the focus the vanished buy or build button
          // left on the page, so a screen reader is not sent back to its top (focusIfFree: never from elsewhere).
          ref={(el) => {
            if (el === null || turnId === undefined || endFocused.current === turnId) return;
            endFocused.current = turnId;
            focusFreeWhenShown(document, el);
          }}
          aria-disabled={busy}
          aria-describedby={endWhy === null ? undefined : 'end-why'}
          onClick={() => act({ type: 'END_TURN' })}
        >
          {t('ui.turn.end')}
        </button>
      )}
      {/* Re-audit r5 u2 L3: the turn waits for the button only because something can still be done; say what. */}
      {showEnd && endWhy !== null && (
        <p id="end-why" className="status end-why" data-testid="end-why">
          {t(endWhy === 'build' ? 'ui.turn.endWhyBuild' : 'ui.turn.endWhyRedeem')}
        </p>
      )}
    </section>
  );
}
