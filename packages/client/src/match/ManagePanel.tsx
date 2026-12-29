/**
 * Property management and debt (ux-spec-v2 §6.8–6.9, #54): the build basket (one «+» per cell, «N рівні · сума»,
 * «Залишок», the Builder discount line, one «Збудувати» for all or nothing), «Моє майно» with mortgage, redeem and
 * level sale, the own debt card with progress, «Сплатити» and a guarded «Оголосити банкрутство», the line for
 * someone else's debt, and «Здатися» / «Вийти» as text buttons behind a consequence card with «Скасувати».
 */
import { surrenderInfoKey } from './surrenderInfo.ts';
import { onHintAction } from './hintAction.ts';
import { useEffect, useRef, useState } from 'react';
import { onCellAction, type CellAction } from './cellAction.ts';
import { keepAboveFoot, showBasket } from './basketView.ts';
import type { ClientIntent } from '@rollisle/protocol';
import type { SkinManifest } from '@rollisle/skins';
import type { Config, State } from '../board/model.ts';
import { formatAmount, type MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useSeatName } from './seatNames.ts';
import type { RoomSession } from '../net/session.ts';
import {
  actionHighlights,
  activeDebt,
  basketTotal,
  buildGroups,
  builderSaving,
  holdings,
  liquidationValue,
  manageMode,
  recommendDebtStep,
  allLevelsMax,
  type ActionHighlights,
  type BuildBlock,
  redeemAfterMortgage,
} from './manage.ts';
import { bpPercent } from './roleText.ts';
import { TimerRing } from './TimerRing.tsx';
import { buyCardModel, skinCellName } from './buyCard.ts';
import { rowTone, sheetRows, sheetSummary, type SheetRow } from './propertySheet.ts';
import { cellName } from './CardPanel.tsx';
import { offerFor } from './ActionBar.tsx';
import { useArmed } from './useArmed.ts';
import { SellLevel } from './SellLevel.tsx';
import { cellRent, rentAtLevel } from './why.ts';
import { Button, Chip } from '../ui/index.ts';
import { Segmented, Select } from '../ui/forms/index.ts';
import { DecisionCard, Money } from '../ui/hud/index.ts';
import { Icon } from '../ui/icon/index.ts';
import { ConfirmModal } from '../ui/overlay/index.ts';
import { useReceivedAt } from './useReceivedAt.ts';
import { focusFreeWhenShown } from '../plan/matchKeys.ts';

type Seat = State['seats'][number]['seat'];

export interface ManagePanelProps {
  readonly session: RoomSession;
  readonly send: (action: ClientIntent) => void;
  readonly onLeave: () => void;
  /** Skin pack for cell names (#84); null until it loads. */
  readonly skin?: SkinManifest | null;
  /** «Перша гра» (#95 decision 3, D61): the own debt card marks one recommended step. */
  readonly recommend?: boolean;
  /** UI redesign M2/M4b: «Здатися» and «Вийти» live in the match menu «☰» (every layout), not at the end of this panel. */
  readonly exitInMenu?: boolean;
  /** Island plan I-A1: what the board should highlight for the open basket or the own debt (null clears). */
  readonly onHighlights?: (h: ActionHighlights | null) => void;
  /**
   * UI redesign S5: the panel lives in the «Майно» sheet that the dock opens, so the holdings show at once, without
   * their own «Моє майно» toggle.
   */
  readonly listAlways?: boolean;
  /** Island plan I-A2: a holdings row picks its cell on the board (its card, the camera). */
  readonly onPickCell?: (cell: number) => void;
  /** Island plan I-A2: the cell picked on the board; its row shows it. */
  readonly pickedCell?: number | null;
  /** Spec §25 З700: under the side panel's tabs «Чиє майно» is a list, not a second row of tabs. */
  readonly whoseList?: boolean;
  /**
   * Re-audit r4 i2 M1, u4 M2: the basket «Збудувати» sent was built; on a phone the sheet steps aside so the buildings
   * are seen growing.
   */
  readonly onBuild?: () => void;
  /**
   * Re-audit r5 i2 L2: the panel goes out of sight after a build (the phone's sheet), so the basket closes too and the
   * board does not keep its gold build outlines with nothing on screen that owns them.
   */
  /** Backlog A13 (З467): the build basket opened or closed. */
  readonly onBasket?: (open: boolean) => void;
  readonly closeBasketAfterBuild?: boolean;
}

type Open = 'none' | 'build' | 'property' | 'surrender' | 'leave';

/** Clarity audit r1 H2: the «why» of each debt cause on the own debt card. */
const DEBT_CAUSES: Readonly<Partial<Record<string, MessageKey>>> = {
  rent: 'ui.debt.cause.rent',
  tax: 'ui.debt.cause.tax',
  card: 'ui.debt.cause.card',
  jailFine: 'ui.debt.cause.jailFine',
  redeemFee: 'ui.debt.cause.redeemFee',
  globalPay: 'ui.debt.cause.globalPay',
};

/** Clarity audit r4 M1: a confirm tap sooner than this after the window opened is ignored. */
const BANKRUPT_GUARD_MS = 500;
/** Clarity audit r4 L5: a tap on the debt's quick step this soon after the last one is ignored (`--lock-after-change`). */
export const QUICK_STEP_GAP_MS = 500;

export function ManagePanel({
  session,
  send,
  onLeave,
  skin = null,
  recommend = false,
  exitInMenu = false,
  onHighlights,
  listAlways = false,
  onPickCell,
  pickedCell = null,
  whoseList = false,
  onBuild,
  closeBasketAfterBuild = false,
  onBasket,
}: ManagePanelProps) {
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  const state = session.state;
  const config = session.welcome?.config ?? null;
  const me = (session.welcome?.seat ?? null) as Seat | null;
  const [open, setOpen] = useState<Open>('none');
  const [basket, setBasket] = useState<readonly number[]>([]);
  const [sent, setSent] = useState<{ seq: number; basket: boolean } | null>(null);
  const [basketChanged, setBasketChanged] = useState(false);
  const [bankruptArmed, setBankruptArmed] = useState(false);
  /** Clarity audit r4 M1 (D490): bankruptcy is asked in its own window; when it opened, to ignore a double tap. */
  const [bankruptAskAt, setBankruptAskAt] = useState<number | null>(null);
  /** Clarity audit r4 M3: the card's own «Сплатити» row is on screen, so the bottom row steps aside. */
  const debtActions = useRef<HTMLDivElement | null>(null);
  const [debtActionsSeen, setDebtActionsSeen] = useState(false);
  const timersAt = useReceivedAt(session.timers);
  const debtOpen =
    session.state !== null && activeDebt(session.state)?.debtor === (session.welcome?.seat ?? null);
  useEffect(() => {
    const el = debtActions.current;
    if (!debtOpen) {
      // A debt that ended (paid, timed out) leaves no window or armed button for the next one.
      setBankruptAskAt(null);
      setBankruptArmed(false);
    }
    if (!debtOpen || el === null || typeof IntersectionObserver !== 'function') {
      setDebtActionsSeen(false);
      return;
    }
    // Only a fully visible row of the card's buttons hides the bottom row: at a scroll edge one of them shows.
    // Scenario audit r5 group 7 H-1 (З372): 90 % of the row still left the bottom 10 px of a wrapped «Заставити …»
    // under the sheet's edge with the bottom row hidden; only a whole row counts now (0.99 for sub-pixel edges).
    const io = new IntersectionObserver(
      ([e]) => setDebtActionsSeen(e !== undefined && e.intersectionRatio >= 0.99),
      { threshold: [0, 0.99, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [debtOpen]);
  /**
   * Scenario audit r3 group 7 M-4 → r4 M-4 (spec §25 З125): the own debt takes free focus to its sum once, as a decision
   * card does; after each step (a mortgage, a sale) whose button went away, focus that fell to the page comes back to
   * it, so the next step is one Tab away rather than at the top of the page.
   */
  const debtHeading = useRef<HTMLSpanElement | null>(null);
  /** The card can come a moment after the debt (the board still plays the move): focus waits for it, once a debt. */
  const debtFocused = useRef(false);
  // A new debt (another sum or creditor) takes the focus once again, even straight after the last one.
  const debtKey = useRef<string | null>(null);
  const debtNow = session.state === null ? null : activeDebt(session.state);
  const debtId = debtNow === null ? null : JSON.stringify(debtNow);
  if (debtId !== debtKey.current) {
    debtKey.current = debtId;
    debtFocused.current = false;
  }
  const onDebtHeading = (el: HTMLSpanElement | null): void => {
    debtHeading.current = el;
    if (el === null || debtFocused.current) return;
    debtFocused.current = true;
    focusFreeWhenShown(document, el);
  };
  // Only after the player's own step (its button went away), without scrolling the list they are working through.
  const sentNow = useRef(sent);
  sentNow.current = sent;
  const debtSeq = debtOpen ? (session.state?.seq ?? null) : null;
  useEffect(() => {
    const el = debtHeading.current;
    if (debtSeq === null || el === null || sentNow.current === null) return;
    const id = requestAnimationFrame(() => {
      if (el.isConnected && document.activeElement === document.body)
        el.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [debtSeq]);
  /** The cell whose «+» or «−» was tapped last (or a hint's «Будувати» put in): after the basket renders, it stays above the foot. */
  const tapped = useRef<number | null>(null);
  /** L08 (#96 decision 4): the holding the hint names stays marked until the list closes. */
  const [highlight, setHighlight] = useState<number | null>(null);
  // #96: «Будувати» of a hint opens the basket with one level on its cell; «Моє майно» opens the holdings.
  useEffect(
    () =>
      onHintAction((a) => {
        if (a.kind === 'build') {
          setOpen('build');
          tapped.current = a.cell;
          setBasket([a.cell]);
          setBasketChanged(true);
        } else if (a.kind === 'property') {
          setOpen('property');
          setHighlight(a.cell);
        }
      }),
    [],
  );

  useEffect(() => {
    if (open !== 'property') setHighlight(null);
  }, [open]);
  /** Backlog A20 (spec §25 З418): the basket comes into view when it opens (basketView.ts). */
  const basketRef = useRef<HTMLDivElement | null>(null);
  const basketOpen = open === 'build';
  useEffect(() => onBasket?.(basketOpen), [basketOpen, onBasket]);
  useEffect(() => {
    if (!basketOpen) return;
    const id = requestAnimationFrame(() => showBasket(basketRef.current));
    return () => cancelAnimationFrame(id);
  }, [basketOpen]);
  useEffect(() => {
    const cell = tapped.current;
    if (cell === null) return;
    tapped.current = null;
    // After the frame's layout settles: the foot grows by the names line as the first level goes in.
    const id = requestAnimationFrame(() => keepAboveFoot(basketRef.current, cell));
    return () => cancelAnimationFrame(id);
  }, [basket]);
  useEffect(() => setSent(null), [state?.seq]);
  /** Backlog A15 (З467): the purchase that was short of cash, so the line can say when there is enough. */
  const [shortBuy, setShortBuy] = useState<string | null>(null);
  const buying =
    state === null || config === null || me === null || state.interrupts.length > 0
      ? null
      : offerFor(state, config, me);
  const buy = buying?.kind === 'buy' ? buying : null;
  // By cell too: an extra roll keeps the turn's id.
  const buyId = buy === null ? null : `${state?.turn?.turnId ?? ''}:${buy.cell}`;
  if (buy !== null && buy.short > 0 && buyId !== shortBuy) setShortBuy(buyId);
  /**
   * Re-audit r4 i2 M1: the own levels when «Збудувати» was sent; the screen hears of the build once the room has built
   * it (a rejected basket keeps the sheet and its «Кошик змінився» hint).
   */
  const builtFrom = useRef<number | null>(null);
  const ownLevels =
    state === null || me === null
      ? 0
      : state.cells.reduce((n, c) => n + (c.owner === me ? c.level : 0), 0);
  useEffect(() => {
    if (builtFrom.current === null || ownLevels <= builtFrom.current) return;
    builtFrom.current = null;
    onBuild?.();
    if (closeBasketAfterBuild) {
      setOpen((o) => (o === 'build' ? 'none' : o));
      setBasket([]);
    }
  }, [ownLevels, onBuild, closeBasketAfterBuild]);
  useEffect(() => {
    if (session.lastRejection !== null) builtFrom.current = null;
    if (session.lastRejection !== null && sent?.basket === true) setBasketChanged(true);
    setSent(null);
    // Only a new rejection counts, so `sent` is read, not watched.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [session.lastRejection]);
  // I-A1: the board follows the basket and the own debt. Keyed by content, so a re-render without a change does
  // not redraw the board.
  const lit =
    state === null || config === null || me === null
      ? null
      : actionHighlights(state, config, me, { build: open === 'build', basket });
  const litKey = JSON.stringify(lit);
  useEffect(() => {
    onHighlights?.(lit);
    // `lit` is read through its key: a new object with the same cells is no change.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [litKey, onHighlights]);
  useEffect(() => () => onHighlights?.(null), [onHighlights]);
  // S5: the cell card's actions run through this panel's guards and its one pending action.
  const cellAct = useRef<(a: CellAction) => void>(() => undefined);
  // Clarity audit r4 L5 (spec §25 З421): when one quick step is done, the same button offers the next one at once;
  // a fast second tap must not mortgage a cell the player did not mean to.
  const lastQuick = useRef(Number.NEGATIVE_INFINITY);
  useEffect(() => onCellAction((a) => cellAct.current(a)), []);
  cellAct.current = () => undefined;

  if (state === null || config === null || me === null || state.status !== 'playing') return null;
  const mine = state.seats.find((s) => s.seat === me);
  const amount = (n: number): string => formatAmount(locale, n);
  const busy = sent !== null && sent.seq === state.seq;
  const act = (action: ClientIntent, isBasket = false): void => {
    if (busy) return;
    setSent({ seq: state.seq, basket: isBasket });
    send(action);
  };
  const debt = activeDebt(state);
  const mode = manageMode(state, me);
  cellAct.current = (a) => {
    const h = holdings(state, config, me).find((x) => x.cell === a.cell);
    const cash = state.seats.find((s) => s.seat === me)?.cash ?? 0;
    if (h === undefined || mode === 'none') return;
    if (a.kind === 'mortgage' && h.mortgage !== null) act({ type: 'MORTGAGE', cell: a.cell });
    else if (a.kind === 'sell' && h.sell !== null) act({ type: 'SELL_UPGRADE', cell: a.cell });
    else if (a.kind === 'redeem' && mode === 'all' && h.redeem !== null && cash >= h.redeem)
      act({ type: 'REDEEM', cell: a.cell });
  };

  // Someone else's debt: one line, everything else waits (§6.9).
  const otherDebt =
    debt !== null && debt.debtor !== me ? (
      <p className="status" data-testid="debt-other">
        {t('ui.debt.other', {
          nick: seatName(debt.debtor),
          amount: amount(debt.amount),
        })}
      </p>
    ) : null;
  if (mine === undefined) return otherDebt;
  // Clarity audit r4 M4 (D493): an empty «Майно» after a bankruptcy or a surrender says why.
  if (mine.status !== 'active')
    return (
      <>
        {otherDebt}
        <p className="hint" data-testid="manage-out">
          {t('ui.banner.outBankrupt')}
        </p>
      </>
    );

  const groups = buildGroups(state, config, me);
  const maxed = allLevelsMax(state, config, me);
  const total = basketTotal(state, config, me, basket);
  const left = mine.cash - total;
  const saving = builderSaving(state, config, me, basket);
  const ownDebt = debt !== null && debt.debtor === me ? debt : null;
  const debtDeadline = session.timers?.deadlines.find((d) => d.scope === 'debt');
  const canBankrupt = ownDebt !== null && liquidationValue(state, config, me) < ownDebt.amount;
  const step = recommend && ownDebt !== null ? recommendDebtStep(state, config, me) : null;
  const debtWhy = (d: NonNullable<typeof ownDebt>, at: number): string | null => {
    const key = DEBT_CAUSES[d.cause];
    if (key === undefined) return null;
    const to = d.creditor.kind === 'player' ? seatName(d.creditor.seat) : t('ui.debt.bank');
    const cell = skinCellName(skin, at, locale) ?? cellName(t, at);
    return t('ui.debt.why', { to, why: t(key, { cell }) });
  };
  // Clarity audit r3 H1: the card's own next step while the sum is short (the cheapest mortgage first, as «Перша
  // гра» recommends), with what it raises.
  const quickStep =
    ownDebt !== null && mine.cash < ownDebt.amount ? recommendDebtStep(state, config, me) : null;
  const quickHolding =
    quickStep === null
      ? undefined
      : holdings(state, config, me).find((h) => h.cell === quickStep.cell);
  const quickAmount =
    quickStep === null || quickHolding === undefined
      ? null
      : quickStep.kind === 'mortgage'
        ? quickHolding.mortgage
        : quickHolding.sell;
  const quick =
    quickStep === null || quickAmount === null ? null : { ...quickStep, amount: quickAmount };
  const quickLabel =
    quick === null
      ? null
      : t(quick.kind === 'mortgage' ? 'ui.debt.stepMortgage' : 'ui.debt.stepSell', {
          name: skinCellName(skin, quick.cell, locale) ?? cellName(t, quick.cell),
          amount: amount(quick.amount),
        });
  const quickAct = (): void => {
    if (quick === null) return;
    const now = performance.now();
    if (now - lastQuick.current < QUICK_STEP_GAP_MS) return;
    lastQuick.current = now;
    act(
      quick.kind === 'mortgage'
        ? { type: 'MORTGAGE', cell: quick.cell }
        : { type: 'SELL_UPGRADE', cell: quick.cell },
    );
  };
  // Clarity audit r4 M2 (D491): when even everything sold and mortgaged falls short, the card says so and the
  // mortgage is no longer the main button.
  const hopeless = ownDebt !== null && canBankrupt && mine.cash < ownDebt.amount;
  const bankruptButton = (
    <button
      type="button"
      className="text-button"
      aria-disabled={busy || !canBankrupt}
      aria-describedby="debt-bankrupt-note"
      onClick={() => {
        if (!canBankrupt) return;
        // Clarity audit r4 M1 (D490): a second tap on the same spot used to end the match; now a window asks, with
        // «Скасувати» first.
        setBankruptArmed(true);
        setBankruptAskAt(performance.now());
      }}
    >
      {bankruptArmed ? t('ui.debt.bankruptConfirm') : t('ui.debt.bankrupt')}
    </button>
  );
  // Clarity audit r2 H1: why «Оголосити банкрутство» is grey, and what it does once it is not.
  const bankruptNote = (
    <span id="debt-bankrupt-note" data-testid="debt-bankrupt-note">
      {canBankrupt ? t('ui.debt.bankruptWhat') : t('ui.debt.bankruptLocked')}
    </span>
  );
  const blockText = (b: BuildBlock): string | null =>
    b.kind === 'mortgage'
      ? t('ui.build.mortgage')
      : b.kind === 'cooldown'
        ? t('ui.build.cooldown', { n: b.turns })
        : null;

  return (
    <section className="manage-panel" data-testid="manage">
      {otherDebt}
      {ownDebt !== null && (
        // S5: the own debt is a clay decision card (line E): what to collect, how far, the timer, «Сплатити» and,
        // guarded and apart, «Оголосити банкрутство». The board shows what can still raise cash (I-A1).
        // Clarity audit r3 H1: on a phone the card left no room for the list it pointed to. It now holds the sum, the
        // shortfall with the timer, a ready next step («Заставити «…» · +N») and «Сплатити»; the way out, the time
        // out and a locked bankruptcy fold under «Докладніше», so a row of «Моє майно» shows under the card.
        <DecisionCard
          className="debt-card"
          testId="debt"
          tone="clay"
          icon={<Icon name="coin" />}
          label={t('ui.debt.collect', { amount: amount(ownDebt.amount) })}
          title={
            <span ref={onDebtHeading} tabIndex={-1}>
              {t('ui.debt.collect', { amount: amount(ownDebt.amount) })}
            </span>
          }
          foot={canBankrupt ? bankruptButton : undefined}
          footNote={canBankrupt ? bankruptNote : undefined}
        >
          {/* Clarity audit r1 H2: whom the debt is owed to and why, what is short, and what happens on time out. */}
          {debtWhy(ownDebt, mine.position) !== null && (
            <p className="debt-why" data-testid="debt-why">
              {debtWhy(ownDebt, mine.position)}
            </p>
          )}
          <div className="debt-status">
            <div className="grow">
              <progress max={ownDebt.amount} value={Math.min(mine.cash, ownDebt.amount)} />
              <p className="debt-progress">
                {mine.cash < ownDebt.amount
                  ? t('ui.debt.short', {
                      cash: amount(mine.cash),
                      short: amount(ownDebt.amount - mine.cash),
                    })
                  : t('ui.debt.progress', {
                      cash: amount(ownDebt.amount),
                      amount: amount(ownDebt.amount),
                    })}
              </p>
            </div>
            {debtDeadline !== undefined && (
              <TimerRing msLeft={debtDeadline.msLeft} receivedAt={timersAt} sound="warn" />
            )}
          </div>
          {/* Backlog B08 (clarity audit r4 L4, spec §25 З419): what the ring counts down to, beside it, not under
              «Докладніше». */}
          {debtDeadline !== undefined && mine.cash < ownDebt.amount && (
            <p className="meta" data-testid="debt-timeout">
              {t('ui.debt.timeout')}
            </p>
          )}
          {hopeless && (
            <p className="debt-hopeless" data-testid="debt-hopeless">
              {t(state.lastRound ? 'ui.debt.hopelessLast' : 'ui.debt.hopeless', {
                total: amount(liquidationValue(state, config, me)),
                amount: amount(ownDebt.amount),
              })}
            </p>
          )}
          <div className="debt-actions" ref={debtActions}>
            {quick !== null && (
              <Button
                variant={hopeless ? 'secondary' : 'primary'}
                className="debt-step"
                data-testid="debt-step"
                aria-disabled={busy}
                onClick={quickAct}
              >
                {quickLabel}
              </Button>
            )}
            <Button
              variant={quick === null && !hopeless ? 'primary' : 'secondary'}
              aria-disabled={busy || mine.cash < ownDebt.amount}
              onClick={() => mine.cash >= ownDebt.amount && act({ type: 'DEBT_PAY' })}
            >
              {t('ui.debt.pay')}
            </Button>
          </div>
          {mine.cash < ownDebt.amount && (
            <details className="debt-more" data-testid="debt-more">
              <summary>{t('ui.debt.more')}</summary>
              <p id="debt-hint" className="hint">
                {/* Scenario audit r3 group 2 M-2 (D449): in the last round trades are closed, so no «міняйся». */}
                {t(state.lastRound ? 'ui.debt.howLast' : 'ui.debt.how')}
              </p>
              {!canBankrupt && (
                <div className="debt-bankrupt">
                  {bankruptButton}
                  {bankruptNote}
                </div>
              )}
            </details>
          )}
          {mine.cash >= ownDebt.amount && (
            <p id="debt-hint" className="hint">
              {t('ui.debt.ready')}
            </p>
          )}
        </DecisionCard>
      )}
      <ConfirmModal
        open={ownDebt !== null && canBankrupt && bankruptAskAt !== null}
        title={t('ui.debt.bankruptAsk')}
        description={t('ui.debt.bankruptWhat')}
        confirmLabel={t('ui.debt.bankruptConfirm')}
        cancelLabel={t('ui.match.cancel')}
        danger
        testId="bankrupt-confirm"
        onConfirm={() => {
          // A tap that lands within half a second of the window opening is the same double tap, not a choice.
          if (bankruptAskAt !== null && performance.now() - bankruptAskAt < BANKRUPT_GUARD_MS)
            return;
          setBankruptAskAt(null);
          act({ type: 'DECLARE_BANKRUPTCY' });
        }}
        onCancel={() => {
          setBankruptAskAt(null);
          setBankruptArmed(false);
        }}
      />

      {mine.fairDiscountThisTurn &&
        (groups.length > 0 ? (
          // E05: the fair is a decision card; «Будувати» opens the basket with the discount.
          <DecisionCard
            className="rl-card"
            testId="fair"
            tone="honey"
            icon={<Icon name="build" />}
            label={t('ui.fair.discount', {
              'term.fair': t('term.fair'),
              'rules.fairDiscount': bpPercent(locale, config.fairUpgradeDiscountBp),
            })}
            title={t('ui.fair.discount', {
              'term.fair': t('term.fair'),
              'rules.fairDiscount': bpPercent(locale, config.fairUpgradeDiscountBp),
            })}
          >
            <p className="meta">{t('ui.fair.expires')}</p>
          </DecisionCard>
        ) : (
          <p className="hint" data-testid="fair">
            {t('ui.fair.fullSetsOnly', { 'term.fair': t('term.fair') })}
          </p>
        ))}
      {buy !== null && buyId === shortBuy && (
        // Backlog A15 (З467): on a phone this sheet covers the buy card, so it says itself what is still short.
        <p className="buy-gap" role="status" data-testid="buy-gap">
          {t(buy.short > 0 ? 'ui.buy.gap' : 'ui.buy.gapDone', {
            amount: amount(buy.short),
            cell: skinCellName(skin, buy.cell, locale) ?? cellName(t, buy.cell),
          })}
        </p>
      )}
      <div className="manage-buttons">
        <button
          type="button"
          data-key="build"
          aria-expanded={open === 'build'}
          aria-disabled={mode !== 'all' || groups.length === 0 || maxed}
          aria-describedby={
            mode === 'all' && (groups.length === 0 || maxed) ? 'build-why' : undefined
          }
          onClick={() => {
            if (mode !== 'all' || groups.length === 0 || maxed) return;
            setBasket([]);
            setBasketChanged(false);
            setOpen(open === 'build' ? 'none' : 'build');
          }}
        >
          {t('ui.build.open')}
        </button>
        {!listAlways && (
          <button
            type="button"
            aria-expanded={open === 'property' || ownDebt !== null}
            onClick={() => setOpen(open === 'property' ? 'none' : 'property')}
          >
            {t('ui.property.open')}
          </button>
        )}
      </div>
      {/* Plan M11: «Будувати» is never grey without a reason. */}
      {mode === 'all' && groups.length === 0 && (
        <p id="build-why" className="hint" data-testid="build-why">
          {t('ui.build.needGroup')}
        </p>
      )}
      {/* Clarity audit r3 M6: every level is built; «Будувати» says so instead of opening a basket without a «+». */}
      {mode === 'all' && maxed && (
        <p id="build-why" className="hint" data-testid="build-why">
          {t('ui.build.maxed')}
        </p>
      )}

      {open === 'build' && mode === 'all' && (
        <div className="basket" data-testid="basket" ref={basketRef}>
          {basket.length === 0 && (
            // Clarity audit r1 H4: an empty basket says how to fill it. Scenario audit r2 group 5 M6: above the rows,
            // so on a 360×640 phone the sticky foot no longer hides all but one property.
            <p className="hint" data-testid="basket-empty">
              {t('ui.build.empty')}
            </p>
          )}
          {groups.map((g) => (
            <ul key={g.group} className="basket-group" data-group={g.group}>
              {g.rows.map((r) => {
                const picked = basket.includes(r.cell);
                const block = r.block;
                const text = block === null ? null : blockText(block);
                // Re-audit r3 u4 M8: what this level costs in the basket (the fair and the token go to the first
                // cells) and what the rent becomes; a picked level shows as a new pip and its button takes it out.
                const price = picked
                  ? total -
                    basketTotal(
                      state,
                      config,
                      me,
                      basket.filter((c) => c !== r.cell),
                    )
                  : basketTotal(state, config, me, [...basket, r.cell]) - total;
                return (
                  <li key={r.cell} className="rl-row" data-picked={picked ? '' : undefined}>
                    <span className="grow">
                      <span id={`build-name-${r.cell}`}>
                        {skinCellName(skin, r.cell, locale) ?? cellName(t, r.cell)}
                      </span>
                      {` · ${'●'.repeat(r.level)}`}
                      <span className="pips-after" aria-hidden="true">
                        {picked && <span className="pip-new">●</span>}
                        {'○'.repeat(Math.max(0, 3 - r.level - (picked ? 1 : 0)))}
                      </span>
                      {block === null && (
                        <small className="basket-after" data-testid="basket-after">
                          {t('ui.build.row', {
                            amount: amount(price),
                            from: amount(cellRent(state, config, r.cell)),
                            to: amount(rentAtLevel(state, config, r.cell, r.level + 1)),
                          })}
                          {/* Clarity audit r1 H4: a discounted level says its usual price. */}
                          {price !== (config.groups[g.group]?.levelPrice ?? price) && (
                            <span className="basket-usual" data-testid="basket-usual">
                              {' '}
                              {t('ui.build.usual', {
                                amount: amount(config.groups[g.group]?.levelPrice ?? price),
                              })}
                            </span>
                          )}
                        </small>
                      )}
                    </span>
                    {block?.kind !== 'max' && (
                      <button
                        type="button"
                        className="stepper"
                        aria-label={picked ? t('ui.build.remove') : t('ui.build.add')}
                        // Scenario r1 g7 M7: «Додати рівень · Цукрова лавка», one name per row for the screen reader
                        // (its own label first, 2.5.3), not three equal «Додати рівень».
                        aria-labelledby={`build-add-${r.cell} build-name-${r.cell}`}
                        id={`build-add-${r.cell}`}
                        aria-pressed={picked}
                        aria-disabled={block !== null}
                        aria-describedby={text === null ? undefined : `build-${r.cell}`}
                        data-cell={r.cell}
                        onClick={() => {
                          if (block !== null) return;
                          setBasketChanged(false);
                          setBasket(
                            picked ? basket.filter((c) => c !== r.cell) : [...basket, r.cell],
                          );
                          tapped.current = r.cell;
                        }}
                      >
                        {picked ? '−' : '+'}
                      </button>
                    )}
                    {text !== null && (
                      <span id={`build-${r.cell}`} className="hint">
                        {text}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ))}
          {/* Re-audit r3 u4 M8: the sum and «Збудувати» stay at the sheet's bottom edge while the rows scroll. */}
          <div className="basket-foot" data-empty={basket.length === 0 ? '' : undefined}>
            <p data-testid="basket-total">
              {t('ui.build.basket', { n: basket.length, amount: amount(total) })}
            </p>
            {basket.length > 0 && (
              // Clarity audit r2 H4: on a 360×640 phone the foot covers the rows, so it names what the levels go on.
              <p className="basket-names" data-testid="basket-names">
                {new Intl.ListFormat(locale, { type: 'conjunction' }).format(
                  basket.map((c) => skinCellName(skin, c, locale) ?? cellName(t, c)),
                )}
              </p>
            )}
            {basket.length > 0 && (
              <p className={left < 0 ? 'hint critical' : 'hint'}>
                {left < 0 ? t('ui.build.noCash') : t('ui.build.left', { amount: amount(left) })}
              </p>
            )}
            {basket.length > 0 && mine.fairDiscountThisTurn && (
              <p className="hint" data-testid="basket-fair">
                {t('ui.build.fairIn', {
                  'term.fair': t('term.fair'),
                  pct: bpPercent(locale, config.fairUpgradeDiscountBp),
                })}
              </p>
            )}
            {saving > 0 && mine.role !== null && (
              <p className="hint" data-testid="basket-role">
                {t('ui.build.roleIn', {
                  'role.name': t(`role.${mine.role}.name`),
                  amount: amount(saving),
                })}
              </p>
            )}
            {basketChanged && <p className="hint">{t('ui.build.changed')}</p>}
            <Button
              variant="primary"
              aria-disabled={busy || basket.length === 0 || left < 0}
              onClick={() => {
                if (basket.length === 0 || left < 0) return;
                if (busy) return;
                builtFrom.current = ownLevels;
                act({ type: 'BUILD_BASKET', cells: [...basket].sort((a, b) => a - b) }, true);
                setBasket([]);
              }}
            >
              {t('ui.build.confirm')}
            </Button>
          </div>
        </div>
      )}

      {(listAlways || open === 'property' || ownDebt !== null) && (
        <PropertyList
          state={state}
          config={config}
          me={me}
          mode={mode}
          busy={busy}
          act={act}
          skin={skin}
          highlight={highlight}
          recommended={step?.cell ?? null}
          onPick={onPickCell}
          picked={pickedCell}
          whoseList={whoseList}
        />
      )}

      {!exitInMenu && (
        <div className="match-menu">
          {open === 'surrender' || open === 'leave' ? (
            <div className="rl-card consequence" role="group">
              <p>
                {open === 'surrender' ? t(surrenderInfoKey(state.round)) : t('ui.match.leaveInfo')}
              </p>
              <button type="button" onClick={() => setOpen('none')}>
                {t('ui.match.cancel')}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  if (open === 'surrender') {
                    setOpen('none');
                    act({ type: 'FORFEIT' });
                  } else onLeave();
                }}
              >
                {open === 'surrender' ? t('ui.match.surrender') : t('ui.match.leave')}
              </button>
            </div>
          ) : (
            <>
              <button type="button" className="text-button" onClick={() => setOpen('surrender')}>
                {t('ui.match.surrender')}
              </button>
              <button type="button" className="text-button" onClick={() => setOpen('leave')}>
                {t('ui.match.leave')}
              </button>
            </>
          )}
        </div>
      )}
      {ownDebt !== null && (
        // Clarity audit r4 M3 (D492): where the card scrolls away with the list, this one button high row (last in the
        // panel, so it sticks to the bottom over the list) keeps what is short, the time and «Сплатити» in view. З372:
        // on any screen; it steps aside only while the card's own row is wholly in view (`data-covered`).
        <div
          className="debt-dock"
          data-testid="debt-dock"
          data-covered={debtActionsSeen || undefined}
        >
          <span className="grow">
            {mine.cash < ownDebt.amount
              ? t('ui.debt.dockShort', { short: amount(ownDebt.amount - mine.cash) })
              : t('ui.debt.dockReady')}
          </span>
          {debtDeadline !== undefined && (
            <TimerRing msLeft={debtDeadline.msLeft} receivedAt={timersAt} />
          )}
          <Button
            variant={mine.cash >= ownDebt.amount ? 'primary' : 'secondary'}
            aria-disabled={busy || mine.cash < ownDebt.amount}
            onClick={() => mine.cash >= ownDebt.amount && act({ type: 'DEBT_PAY' })}
          >
            {t('ui.debt.pay')}
          </Button>
          {/* Scenario audit r4 group 7 H-1 (spec §25 З125): while the sum is short the row also offers the card's next
              step, so the grey «Сплатити» is not the only button in view with the way to the money scrolled under it. */}
          {mine.cash < ownDebt.amount && quickLabel !== null && (
            <Button
              variant={hopeless ? 'secondary' : 'primary'}
              className="debt-dock-step"
              data-testid="debt-dock-step"
              aria-disabled={busy}
              onClick={quickAct}
            >
              {quickLabel}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

interface PropertyListProps {
  readonly state: State;
  readonly config: Config;
  readonly me: Seat;
  readonly mode: ReturnType<typeof manageMode>;
  readonly busy: boolean;
  readonly act: (action: ClientIntent) => void;
  readonly skin: SkinManifest | null;
  /** L08: the cell to mark, or null. */
  readonly highlight: number | null;
  /** #95: the debt step to recommend, or null. */
  readonly recommended: number | null;
  /** Island plan I-A2: picks the row's cell on the board. */
  readonly onPick: ((cell: number) => void) | undefined;
  /** Island plan I-A2: the cell picked on the board, or null. */
  readonly picked: number | null;
  /** З700: «Чиє майно» as a list, not a second row of tabs. */
  readonly whoseList: boolean;
}

/**
 * «Моє майно» (UI redesign S5, artboard «Шторка „Моє майно“»): a summary chip, «Моє» or another player's holdings,
 * one row per holding with its group stripe, «group n з total · рента», the price under a coin and, on own rows, the
 * actions. In one's own debt only mortgage and level sale (§4.8); other players' rows are read-only.
 */
function PropertyList({
  state,
  config,
  me,
  mode,
  busy,
  act,
  skin,
  highlight,
  recommended,
  onPick,
  picked,
  whoseList,
}: PropertyListProps) {
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  const [whose, setWhose] = useState<string>(String(me));
  const sale = useArmed();
  const listRef = useRef<HTMLUListElement>(null);
  const inDebt = mode === 'debt';
  // Clarity audit r2 H1: the own debt opens «Моє», not the tab looked at before, and brings the first row that can
  // still raise cash into view (on a phone the list starts below the debt card).
  useEffect(() => {
    if (!inDebt) return;
    setWhose(String(me));
    const id = requestAnimationFrame(() => {
      const list = listRef.current;
      const first =
        list?.querySelector<HTMLElement>('li[data-recommended] .holding-actions button') ??
        list?.querySelector<HTMLElement>('.holding-actions button:not([aria-disabled="true"])');
      first?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(id);
  }, [inDebt, me]);
  const others = state.seats.filter((s) => s.seat !== me && s.status === 'active');
  // A player who left the match (or went bankrupt) leaves the switch: back to «Моє».
  const seat = others.some((s) => String(s.seat) === whose) ? (Number(whose) as Seat) : me;
  const own = seat === me;
  const cash = state.seats.find((s) => s.seat === me)?.cash ?? 0;
  const amount = (n: number): string => formatAmount(locale, n);
  const Whose = whoseList ? Select : Segmented;
  const off = mode === 'none' || busy;
  const rows = sheetRows(state, config, seat);
  const summary = sheetSummary(rows);
  const actions = new Map(holdings(state, config, me).map((h) => [h.cell, h]));
  const name = (cell: number): string => skinCellName(skin, cell, locale) ?? cellName(t, cell);
  const groupName = (row: SheetRow): string =>
    row.group === null
      ? t('ui.sheet.infra')
      : (buyCardModel(config, row.cell, skin, locale)?.groupName ?? row.group);
  return (
    <div className="holdings" data-testid="holdings">
      <div className="holdings-head">
        {others.length > 0 && (
          <Whose
            value={String(seat)}
            label={t('ui.sheet.whose')}
            hideLabel
            options={[
              { value: String(me), label: t('ui.sheet.mine') },
              ...others.map((s) => ({
                value: String(s.seat),
                label: seatName(s.seat),
              })),
            ]}
            onChange={setWhose}
            testId="holdings-whose"
          />
        )}
        <Chip>{t('ui.sheet.summary', { n: summary.count, amount: amount(summary.value) })}</Chip>
      </div>
      {rows.length === 0 && <p className="hint">{t('ui.sheet.none')}</p>}
      <ul ref={listRef} className="property-list" data-testid={own ? 'property' : 'property-other'}>
        {rows.map((r) => {
          const h = own ? actions.get(r.cell) : undefined;
          const mark =
            own && r.cell === recommended
              ? 'recommended'
              : own && r.cell === highlight
                ? 'marked'
                : '';
          return (
            <li
              key={r.cell}
              data-cell={r.cell}
              data-group={rowTone(r)}
              className={`rl-row holding ${mark}`.trim()}
              aria-current={mark === '' ? undefined : 'true'}
              data-recommended={mark === 'recommended' ? 'true' : undefined}
              data-mortgaged={r.mortgaged ? 'true' : undefined}
              data-picked={r.cell === picked ? 'true' : undefined}
            >
              <span className="stripe" aria-hidden="true" />
              <span className="grow">
                <span className="holding-name">
                  {onPick === undefined ? (
                    name(r.cell)
                  ) : (
                    <button
                      type="button"
                      className="holding-pick"
                      aria-pressed={r.cell === picked}
                      onClick={() => onPick(r.cell)}
                    >
                      {name(r.cell)}
                    </button>
                  )}
                  {r.level > 0 && (
                    <span className="pips" aria-hidden="true">
                      {'●'.repeat(r.level)}
                    </span>
                  )}
                  {mark === 'recommended' && <Chip>{t('ui.debt.recommended')}</Chip>}
                </span>
                <small>
                  {t('ui.sheet.groupLine', {
                    'group.name': groupName(r),
                    n: r.have,
                    total: r.total,
                    amount: amount(r.rent),
                  })}
                </small>
              </span>
              <Money amount={r.price} />
              {h !== undefined && (
                <span className="holding-actions">
                  {h.mortgage !== null && (
                    <button
                      type="button"
                      aria-disabled={off}
                      // З770, WCAG 2.5.3: the name keeps every word on the button, the small line too.
                      aria-label={`${t('ui.property.mortgage', { amount: amount(h.mortgage) })} ${t(
                        'ui.property.mortgageNote',
                        { amount: amount(redeemAfterMortgage(state, config, me, h.cell)) },
                      )} · ${name(h.cell)}`}
                      onClick={() => !off && act({ type: 'MORTGAGE', cell: h.cell })}
                    >
                      {t('ui.property.mortgage', { amount: amount(h.mortgage) })}{' '}
                      <small className="btn-note">
                        {t('ui.property.mortgageNote', {
                          amount: amount(redeemAfterMortgage(state, config, me, h.cell)),
                        })}
                      </small>
                    </button>
                  )}
                  {h.redeem !== null && (
                    <button
                      type="button"
                      aria-disabled={off || mode === 'debt' || cash < h.redeem}
                      aria-label={`${t('ui.property.redeem', { amount: amount(h.redeem) })} · ${name(h.cell)}`}
                      onClick={() =>
                        !off &&
                        mode !== 'debt' &&
                        h.redeem !== null &&
                        cash >= h.redeem &&
                        act({ type: 'REDEEM', cell: h.cell })
                      }
                    >
                      {t('ui.property.redeem', { amount: amount(h.redeem) })}
                    </button>
                  )}
                  {h.sell !== null && (
                    <SellLevel
                      cell={h.cell}
                      sell={h.sell}
                      off={off}
                      // In one's own debt the clock is running: one tap, as before (re-audit r3 u4 M4).
                      ask={mode !== 'debt'}
                      armed={sale.armed === h.cell}
                      confirm={sale.confirm}
                      rent={{
                        from: cellRent(state, config, h.cell),
                        to: rentAtLevel(state, config, h.cell, h.level - 1),
                      }}
                      onSell={() => act({ type: 'SELL_UPGRADE', cell: h.cell })}
                    />
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
