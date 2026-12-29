/**
 * Trades (ux-spec-v2 §6.7, #53; UI redesign S4): a draft with «Даєш» / «Отримуєш», at most one holding a side plus
 * cash, the «віддаєш · отримуєш» line with «Чесно», the 67% rule, the price cap and the pair limit; one outgoing
 * offer with «Скасувати»; incoming offers with «Прийняти / Змінити / Відхилити», and a second tap when the trade
 * completes or breaks a group (M06b). Each is a decision card v2 (teal ribbon) in the card slot; holdings are tiles in
 * their group colour and money is a stepper that also takes a typed amount.
 * Other panels open a filled draft through `requestHintAction({ kind: 'trade', … })` (hint L04, «Хочу це» on the board).
 */
import { onHintAction } from './hintAction.ts';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { ClientIntent } from '@rollisle/protocol';
import type { SkinManifest } from '@rollisle/skins';
import type { Config, State } from '../board/model.ts';
import { formatAmount, type Locale, type Translate } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useSeatName } from './seatNames.ts';
import type { RoomSession } from '../net/session.ts';
import { Button, ContextButton } from '../ui/index.ts';
import { DecisionCard, Money, groupRibbon } from '../ui/hud/index.ts';
import { Segmented, Stepper } from '../ui/forms/index.ts';
import { Icon } from '../ui/icon/index.ts';
import { bpPercent } from './roleText.ts';
import { skinCellName } from './buyCard.ts';
import { cellName } from './CardPanel.tsx';
import { isRepeat } from './tradeRepeat.ts';
import { waitEnds } from './tradeWait.ts';
import { focusIfFree } from '../plan/matchKeys.ts';
import {
  EMPTY_BUNDLE,
  acceptWait,
  bundleValue,
  checkDraft,
  groupChanges,
  groupGains,
  nominalOf,
  pairLimit,
  nearlyEven,
  priceCap,
  unfairGap,
  cashRange,
  tradableCells,
  type Bundle,
  type Draft,
  type Offer,
  type Seat,
} from './trade.ts';

export interface TradePanelProps {
  readonly session: RoomSession;
  readonly send: (action: ClientIntent) => void;
  /** Skin pack for cell names (#84); null until it loads. */
  readonly skin?: SkinManifest | null;
  /** Issue 101: the reactions button, on the «Обмін» row when it shows, else on its own row. */
  readonly beside?: ReactNode;
  /**
   * Safety audit r1 M3 (D324): seats of players this viewer blocked during the match. Their offers to the viewer are
   * rejected at once and not shown (the sender sees an ordinary rejection).
   */
  readonly blockedSeat?: (seat: number) => boolean;
  /** З1000: a match on the device has no list of players from a room; who of the seats is a person. */
  readonly personAt?: (seat: number) => boolean;
  /**
   * Clarity audit r3 M2: an offer was sent; `maxed` when its cash was already the most the rules (or the purse) allow,
   * so a refusal must not advise offering more.
   */
  readonly onOffer?: (to: number, maxed: boolean) => void;
  /** Clarity audit r4 M7 (D496): a trade draft opens (true) or closes (false), so «Кинути» steps back meanwhile. */
  readonly onDraft?: (open: boolean) => void;
  /**
   * Spec §25 З701: the panel is the «Обмін» tab of a wide screen. Shown with nothing in it, it opens a draft; a draft
   * left untouched goes with the tab; once its last card is gone `onRest` leaves the empty tab. `byPlayer`: the player
   * closed or answered it here, not the other side or its time.
   */
  readonly tab?: { readonly shown: boolean; readonly onRest: (byPlayer: boolean) => void };
}

interface Editing {
  readonly draft: Draft;
  /** Set when the draft answers an incoming offer (TRADE_COUNTER). */
  readonly counter: Offer | null;
}

const emptyBundle = (b: Bundle): boolean =>
  b.cash === 0 && b.jailPass === 0 && b.cells.length === 0;
/** A new draft nobody has put anything into. */
const untouched = ({ draft, counter }: Editing): boolean =>
  counter === null && emptyBundle(draft.give) && emptyBundle(draft.get);

/** What a keyboard can land on in the draft (not an icon's `<use href>`). */
const DRAFT_FOCUSABLE = 'button:not([disabled]), a[href], input, select, textarea, [tabindex="0"]';

export function TradePanel({
  session,
  send,
  skin = null,
  beside = null,
  blockedSeat,
  personAt,
  onOffer,
  onDraft,
  tab,
}: TradePanelProps) {
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  const state = session.state;
  const config = session.welcome?.config ?? null;
  const me = (session.welcome?.seat ?? null) as Seat | null;
  const [editing, setEditing] = useState<Editing | null>(null);
  // З701: a draft the tab opened by itself is not yet a trade begun, so «Кинути» stays the main button.
  const draftOpen = editing !== null && !(tab !== undefined && untouched(editing));
  const onDraftRef = useRef(onDraft);
  onDraftRef.current = onDraft;
  useEffect(() => {
    onDraftRef.current?.(draftOpen);
  }, [draftOpen]);
  useEffect(() => () => onDraftRef.current?.(false), []);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  // Code audit r3 rules M1 (З191): a sent draft stays open until the room takes it, so a refusal keeps what was set.
  const [sending, setSending] = useState<{ readonly to: Seat; readonly seq: number } | null>(null);
  // When each wait before a new offer to that seat ends, on this device's clock (tradeWait.ts). The ends live in the
  // session, so a remount (a layout change) does not start an old wait over.
  const clock = session.waitClock;
  const [waitEndsAt, setWaitEndsAt] = useState(() => clock.ends);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    clock.ends = waitEnds(session.tradeWaits, clock.ends, Date.now());
    setWaitEndsAt(clock.ends);
  }, [session.tradeWaits, clock]);
  const lastEnd = Math.max(0, ...[...waitEndsAt.values()].map((e) => e.at));
  useEffect(() => {
    if (lastEnd <= Date.now()) return;
    setNow(Date.now());
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= lastEnd) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
  }, [lastEnd]);
  useEffect(() => setSending(null), [session.lastRejection]);
  // The room took the sent draft: its offer or counter opened in a batch after the send.
  const takenSeq = sending === null ? undefined : session.sentOffers[sending.to];
  useEffect(() => {
    if (sending === null || takenSeq === undefined || takenSeq <= sending.seq) return;
    setSending(null);
    setEditing(null);
  }, [sending, takenSeq]);
  // #96: L04 «Запропонувати» opens a draft to that player asking for the missing property.
  useEffect(
    () =>
      onHintAction((h) => {
        if (h.kind !== 'trade' || me === null) return;
        setEditing({
          draft: {
            from: me,
            to: h.target as Seat,
            give: { ...EMPTY_BUNDLE, cash: h.cash, cells: h.give === null ? [] : [h.give] },
            get: { ...EMPTY_BUNDLE, cells: h.cell === null ? [] : [h.cell] },
          },
          counter: null,
        });
      }),
    [me],
  );

  useEffect(() => setSentAt(null), [state?.seq, session.lastRejection]);

  // D324: one TRADE_REJECT per offer from a blocked seat; the engine refuses a second one anyway.
  const autoRejected = useRef(new Set<number>());
  useEffect(() => {
    if (state === null || me === null || blockedSeat === undefined || state.status !== 'playing')
      return;
    for (const o of Object.values(state.trades)) {
      if (o.to !== me || !blockedSeat(o.from) || autoRejected.current.has(o.id)) continue;
      autoRejected.current.add(o.id);
      send({ type: 'TRADE_REJECT', offerId: o.id });
    }
  }, [state, me, blockedSeat, send]);

  const playing =
    state !== null &&
    config !== null &&
    me !== null &&
    state.status === 'playing' &&
    state.seats.some((s) => s.seat === me && s.status === 'active');
  const offers = playing ? Object.values(state.trades) : [];
  const outgoing = offers.filter((o) => o.from === me);
  const incoming = offers.filter((o) => o.to === me && blockedSeat?.(o.from) !== true);
  const others = playing ? state.seats.filter((s) => s.seat !== me && s.status === 'active') : [];
  // Backlog A14 (З467): «Обмін» opens on a person, not on the bot that happens to sit first.
  const isPerson = (seat: number): boolean =>
    (personAt?.(seat) ?? session.players.some((p) => p.seat === seat)) &&
    session.leftSeats?.seats.some((x) => x === seat) !== true &&
    blockedSeat?.(seat) !== true;
  const first = others.find((s) => isPerson(s.seat)) ?? others[0];
  const startDraft = (from: Seat, to: Seat): void =>
    setEditing({ draft: { from, to, give: EMPTY_BUNDLE, get: EMPTY_BUNDLE }, counter: null });

  const tabShown = tab?.shown;
  const cards = (editing === null ? 0 : 1) + outgoing.length + incoming.length;
  useLayoutEffect(() => {
    if (tabShown === undefined) return;
    if (!tabShown) setEditing((e) => (e !== null && untouched(e) ? null : e));
    else if (cards === 0 && playing && !state.lastRound && first !== undefined)
      startDraft(me, first.seat);
    // Only when the tab is shown or left, or the match starts under it: a draft closed there does not open again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabShown, playing]);
  const onRestRef = useRef(tab?.onRest);
  onRestRef.current = tab?.onRest;
  const hadCards = useRef(false);
  /** The last thing done here closed or answered a card (a sent draft waits for the other side instead). */
  const byPlayer = useRef(false);
  useEffect(() => {
    if (hadCards.current && cards === 0 && tabShown === true) onRestRef.current?.(byPlayer.current);
    hadCards.current = cards > 0;
  }, [cards, tabShown]);

  if (state === null || config === null || me === null || state.status !== 'playing') {
    return beside === null ? null : <div className="trade-open">{beside}</div>;
  }
  const mine = state.seats.find((s) => s.seat === me);
  if (mine === undefined || mine.status !== 'active') {
    return beside === null ? null : <div className="trade-open">{beside}</div>;
  }

  const top = state.interrupts.at(-1);
  const ownDebt = top?.kind === 'debt' && top.debtor === me;
  const busy = sentAt !== null && sentAt === state.seq;
  const act = (action: ClientIntent): void => {
    if (busy) return;
    setSentAt(state.seq);
    byPlayer.current = action.type !== 'TRADE_OFFER' && action.type !== 'TRADE_COUNTER';
    send(action);
  };
  const name: CellNamer = (cell) => skinCellName(skin, cell, locale) ?? cellName(t, cell);

  return (
    <section className="trade-panel" data-testid="trades">
      {incoming.map((o) => (
        <Incoming
          key={o.id}
          offer={o}
          state={state}
          config={config}
          busy={busy}
          confirming={confirm === o.id}
          name={name}
          onAccept={() => {
            if (groupChanges(state, config, o).length > 0 && confirm !== o.id) {
              setConfirm(o.id);
              return;
            }
            setConfirm(null);
            act({ type: 'TRADE_ACCEPT', offerId: o.id, expectedVersion: o.version });
          }}
          onReject={() => act({ type: 'TRADE_REJECT', offerId: o.id })}
          onCounter={() =>
            setEditing({
              draft: { from: me, to: o.from, give: o.get, get: o.give },
              counter: o,
            })
          }
        />
      ))}
      {outgoing.map((o) => (
        <div key={o.id} className="trade-card" data-testid="trade-outgoing">
          <DecisionCard
            tone="teal"
            icon={<Icon name="trade" />}
            title={t('ui.trade.sent', { nick: seatName(o.to) })}
            label={t('ui.trade.sent', { nick: seatName(o.to) })}
            foot={
              <Button
                aria-disabled={busy}
                onClick={() => act({ type: 'TRADE_CANCEL', offerId: o.id })}
              >
                {t('ui.trade.cancel')}
              </Button>
            }
            footNote={t('ui.trade.waiting')}
          >
            <OfferTerms offer={o} viewer={me} state={state} config={config} name={name} />
          </DecisionCard>
        </div>
      ))}
      {editing === null && outgoing.length === 0 && first !== undefined ? (
        <div className="trade-open">
          {/* Out of sight on every layout: the phone's dock and the key «T» press it (З701: the desktop tab opens the draft). */}
          <button
            type="button"
            data-key="trade"
            aria-disabled={state.lastRound}
            aria-describedby={state.lastRound ? 'trades-closed' : undefined}
            onClick={() => !state.lastRound && startDraft(me, first.seat)}
          >
            {t('ui.trade.open')}
          </button>
          {state.lastRound && (
            <span id="trades-closed" className="hint">
              {t('ui.trade.closed')}
            </span>
          )}
          {beside}
        </div>
      ) : (
        beside !== null && <div className="trade-open">{beside}</div>
      )}
      {editing !== null && (
        <DraftCard
          editing={editing}
          state={state}
          config={config}
          busy={busy}
          recipients={editing.counter === null ? others.map((s) => s.seat) : [editing.draft.to]}
          name={name}
          repeat={isRepeat(session.closedOffers, state, editing.draft, config)}
          waitSec={
            // D161: «Змінити» is not asked to wait; D48: nor is a debtor in its own debt phase.
            editing.counter !== null || ownDebt
              ? 0
              : Math.max(0, Math.ceil(((waitEndsAt.get(editing.draft.to)?.at ?? 0) - now) / 1000))
          }
          onChange={(draft) => setEditing({ ...editing, draft })}
          onClose={() => {
            byPlayer.current = true;
            setEditing(null);
          }}
          onSend={() => {
            const { draft, counter } = editing;
            const give = { ...draft.give, cells: [...draft.give.cells] };
            const get = { ...draft.get, cells: [...draft.get.cells] };
            setSending({ to: draft.to, seq: state.seq });
            // A counter is not checked against the range: it never counts as maxed.
            const range = counter === null ? cashRange(state, config, draft) : null;
            onOffer?.(draft.to, range !== null && range.field === 'give' && give.cash >= range.max);
            act(
              counter === null
                ? { type: 'TRADE_OFFER', to: draft.to, give, get }
                : {
                    type: 'TRADE_COUNTER',
                    offerId: counter.id,
                    expectedVersion: counter.version,
                    give,
                    get,
                  },
            );
          }}
        />
      )}
    </section>
  );
}

/** Name of a cell: the skin's, or its number before the pack loads. */
type CellNamer = (cell: number) => string;

/** Group colour token of a holding (`a`…`f`, `infra`), as the decision cards use it. */
function groupTokenOf(config: Config, cell: number): string {
  const def = config.board[cell];
  return def?.kind === 'property' ? def.group.toLowerCase() : 'infra';
}

/** The pass card as a trade item: its skin name and the value it counts for (D34: the fine). */
function passLabel(t: Translate, config: Config, locale: Locale): string {
  return `${t('term.pass')} · ${formatAmount(locale, config.jailFine)}`;
}

/** A holding as a tile: the group colour as a stripe, «name · nominal». */
function HoldingText({ config, name, cell }: { config: Config; name: CellNamer; cell: number }) {
  const { locale } = useI18n();
  return (
    <>
      <span className="trade-stripe" aria-hidden="true" />
      <span className="trade-item-text">
        {name(cell)} · {formatAmount(locale, nominalOf(config, cell) ?? 0)}
      </span>
    </>
  );
}

function stripeStyle(config: Config, cell: number): CSSProperties {
  return groupRibbon(groupTokenOf(config, cell));
}

/** One side of an offer, read only: holding tiles, the pass card and the cash. */
function BundleItems({ b, config, name }: { b: Bundle; config: Config; name: CellNamer }) {
  const { t, locale } = useI18n();
  const none = b.cells.length === 0 && b.jailPass === 0 && b.cash === 0;
  return (
    <ul className="trade-items">
      {b.cells.map((c) => (
        <li key={c} className="trade-item" style={stripeStyle(config, c)}>
          <HoldingText config={config} name={name} cell={c} />
        </li>
      ))}
      {b.jailPass === 1 && (
        <li className="trade-item pass">
          <span className="trade-stripe" aria-hidden="true" />
          <span className="trade-item-text">{passLabel(t, config, locale)}</span>
        </li>
      )}
      {(b.cash > 0 || none) && (
        <li className="trade-cash">
          <Money amount={b.cash} />
        </li>
      )}
    </ul>
  );
}

function OfferTerms({
  offer,
  viewer,
  state,
  config,
  name,
}: {
  offer: Offer;
  viewer: Seat;
  state: State;
  config: Config;
  name: CellNamer;
}) {
  const { t, locale } = useI18n();
  // Terms are written from the sender's side; the receiver reads them mirrored.
  const give = offer.from === viewer ? offer.give : offer.get;
  const get = offer.from === viewer ? offer.get : offer.give;
  const gv = bundleValue(state, config, give);
  const tv = bundleValue(state, config, get);
  return (
    <div className="trade-terms">
      <dl className="trade-columns">
        <div>
          <dt>{t('ui.trade.give')}</dt>
          <dd>
            <BundleItems b={give} config={config} name={name} />
          </dd>
        </div>
        <div>
          <dt>{t('ui.trade.get')}</dt>
          <dd>
            <BundleItems b={get} config={config} name={name} />
          </dd>
        </div>
      </dl>
      <p className="hint">
        {t('ui.trade.values', {
          give: formatAmount(locale, gv),
          get: formatAmount(locale, tv),
        })}
      </p>
      {/* Clarity audit r1 H5: the percent alone was read either way. */}
      <p className="hint" data-testid="trade-terms-balance">
        {balanceText(t, locale, gv, tv)}
      </p>
    </div>
  );
}

/** «Ти віддаєш на 70 більше, ніж отримуєш», from the viewer's side. */
function balanceText(t: Translate, locale: Locale, give: number, get: number): string {
  if (give === get) return t('ui.trade.even');
  return give > get
    ? t('ui.trade.giveMore', { amount: formatAmount(locale, give - get) })
    : t('ui.trade.getMore', { amount: formatAmount(locale, get - give) });
}

interface IncomingProps {
  readonly offer: Offer;
  readonly state: State;
  readonly config: Config;
  readonly busy: boolean;
  readonly confirming: boolean;
  readonly onAccept: () => void;
  readonly onReject: () => void;
  readonly onCounter: () => void;
  readonly name: CellNamer;
}

function Incoming({
  offer,
  state,
  config,
  busy,
  confirming,
  onAccept,
  onReject,
  onCounter,
  name,
}: IncomingProps) {
  const { t } = useI18n();
  const seatName = useSeatName();
  const wait = acceptWait(state, offer);
  const check = checkDraft(state, config, offer, true);
  const blocked = wait !== null || check.problems.length > 0;
  const groups = groupChanges(state, config, offer);
  const gains = groupGains(state, config, offer);
  const title = t('ui.trade.incoming', { nick: seatName(offer.from) });
  return (
    <div className="trade-card incoming" data-testid="trade-incoming">
      <DecisionCard
        tone="teal"
        icon={<Icon name="trade" />}
        kicker={offer.version > 1 ? t('ui.trade.changed') : undefined}
        title={title}
        label={title}
      >
        <OfferTerms offer={offer} viewer={offer.to} state={state} config={config} name={name} />
        {groups.map((s) => (
          <p key={s} className="hint trade-warn">
            {t('ui.trade.groupWarn', { nick: seatName(s) })}
            {/* Clarity audit r4 M8 (D497): what a full group in someone else's hands means. */}
            {s !== offer.to && gains.includes(s) && (
              <>
                {' '}
                <strong className="trade-warn-why">{t('ui.trade.groupWhy')}</strong>
              </>
            )}
          </p>
        ))}
        {wait?.kind === 'auction' && <p className="hint">{t('ui.trade.afterAuction')}</p>}
        {wait?.kind === 'debt' && (
          <p className="hint">{t('ui.trade.debtWait', { nick: seatName(wait.debtor) })}</p>
        )}
        <div className="trade-actions">
          <ContextButton
            className="trade-accept"
            aria-disabled={busy || blocked}
            onClick={() => !blocked && onAccept()}
          >
            {confirming ? t('ui.trade.confirm') : t('ui.trade.accept')}
          </ContextButton>
          <div className="trade-actions-row">
            <Button
              aria-disabled={busy || state.lastRound}
              onClick={() => !busy && !state.lastRound && onCounter()}
            >
              {t('ui.trade.counter')}
            </Button>
            <Button aria-disabled={busy} onClick={onReject}>
              {t('ui.trade.reject')}
            </Button>
          </div>
        </div>
      </DecisionCard>
    </div>
  );
}

interface DraftProps {
  readonly editing: Editing;
  readonly state: State;
  readonly config: Config;
  readonly busy: boolean;
  readonly recipients: readonly Seat[];
  readonly onChange: (draft: Draft) => void;
  readonly onClose: () => void;
  readonly onSend: () => void;
  readonly name: CellNamer;
  /** Scenario audit r1 group 2 H1: the room would refuse this draft as the same offer again. */
  readonly repeat: boolean;
  /** З191: seconds before the room takes a new offer to this seat; 0 = now. */
  readonly waitSec: number;
}

/** Steps of the money stepper; a typed amount can be anything. */
const CASH_STEP = 10;

function DraftCard({
  editing,
  state,
  config,
  busy,
  recipients,
  onChange,
  onClose,
  onSend,
  name,
  repeat,
  waitSec,
}: DraftProps) {
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  // Issue 105: on a phone the draft opens below the board; it comes into view once, when it opens, from its title (in
  // the match frame's card slot a draft taller than the slot would otherwise show its foot without the heading).
  const draftRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // After the frame's own «show the newest» scroll, which runs on the same change.
    const id = requestAnimationFrame(() => {
      draftRef.current?.scrollIntoView?.({ block: 'start' });
      // Scenario r1 g7 M5: «Почати обмін» (or T) is gone with the draft open, so a free focus (the page, the action
      // bar) lands in the draft, not at the start of the page.
      focusIfFree(document, draftRef.current?.querySelector<HTMLElement>(DRAFT_FOCUSABLE));
    });
    return () => cancelAnimationFrame(id);
  }, []);
  // Re-audit r5 u3 L7: Esc closes the draft like its «✕», when the focus is in the draft or nowhere (a dialog over it
  // keeps its own Esc).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const at = document.activeElement;
      if (at !== null && at !== document.body && draftRef.current?.contains(at) !== true) return;
      e.preventDefault();
      closeRef.current();
      // M5: focus goes back to «Почати обмін», which comes back with the draft closed.
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('[data-key="trade"]')?.focus({ preventScroll: true }),
      );
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const { draft } = editing;
  const check = checkDraft(state, config, draft);
  const pair = pairLimit(state, config, draft.from, draft.to);
  const mult = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(
    Math.floor((10000 * 100) / config.trade.minReceiveBp) / 100,
  );
  const cash = (s: Seat): number => state.seats.find((x) => x.seat === s)?.cash ?? 0;
  const passes = (s: Seat): number => state.seats.find((x) => x.seat === s)?.jailPasses ?? 0;
  const side = (key: 'give' | 'get', owner: Seat, other: Seat) => {
    const b = draft[key];
    const cells = tradableCells(state, config, owner, other);
    const set = (next: Bundle): void => onChange({ ...draft, [key]: next });
    const id = `trade-${key}`;
    // D269: cash goes one way only, so this side's cash waits while the other side has some.
    const cashLocked = b.cash === 0 && draft[key === 'give' ? 'get' : 'give'].cash > 0;
    return (
      <fieldset className="trade-side">
        <legend id={id}>{t(key === 'give' ? 'ui.trade.give' : 'ui.trade.get')}</legend>
        {/* Scenario audit r1 group 2 M4: cash first, so a long list of holdings never pushes it under the card's foot. */}
        <Stepper
          value={b.cash}
          min={0}
          max={cash(owner)}
          step={CASH_STEP}
          onChange={(n) => set({ ...b, cash: n })}
          label={t('ui.trade.cash')}
          downLabel={t('ui.trade.cashLess')}
          upLabel={t('ui.trade.cashMore')}
          hideLabel
          editable
          disabled={cashLocked}
          inputTestId={`${id}-cash`}
        />
        {cashLocked && (
          <span className="hint" data-testid={`${id}-cash-one-side`}>
            {t('ui.trade.cashOneSide')}
          </span>
        )}
        <div className="trade-cells">
          {cells.map((c) => {
            const picked = b.cells.includes(c);
            const locked = !picked && b.cells.length >= 1;
            return (
              <button
                key={c}
                type="button"
                className="trade-item"
                style={stripeStyle(config, c)}
                aria-pressed={picked}
                aria-disabled={locked}
                aria-describedby={locked ? `${id}-one` : undefined}
                data-cell={c}
                onClick={() => {
                  if (locked) return;
                  set({ ...b, cells: picked ? [] : [c] });
                }}
              >
                <HoldingText config={config} name={name} cell={c} />
              </button>
            );
          })}
          {(b.jailPass === 1 || (passes(owner) === 1 && passes(other) === 0)) && (
            // D34: the pass card of the hold is an item of a trade, at the fine's value.
            <button
              type="button"
              className="trade-item pass"
              aria-pressed={b.jailPass === 1}
              data-testid={`${id}-pass`}
              onClick={() => set({ ...b, jailPass: b.jailPass === 1 ? 0 : 1 })}
            >
              <span className="trade-stripe" aria-hidden="true" />
              <span className="trade-item-text">{passLabel(t, config, locale)}</span>
            </button>
          )}
        </div>
        {b.cells.length >= 1 && cells.length > 1 && (
          <span id={`${id}-one`} className="hint">
            {t('ui.trade.oneHolding')}
          </span>
        )}
      </fieldset>
    );
  };
  const holding = [...draft.give.cells, ...draft.get.cells][0];
  const holdingValue =
    holding === undefined
      ? null
      : bundleValue(state, config, { ...EMPTY_BUNDLE, cells: [holding] });
  const blocked = check.problems.length > 0 || repeat;
  const fair =
    check.giveValue + check.getValue > 0 &&
    nearlyEven(check) &&
    !check.problems.some((p) => p.kind === 'unfair' || p.kind === 'cashBothSides');
  const gap = check.problems.some((p) => p.kind === 'unfair') ? unfairGap(config, check) : null;
  // Clarity audit r2 H2: the old advice only where it can be followed (cash goes one way, D269); the range and a
  // button that puts the nearest allowed sum in.
  const range = gap === null ? null : cashRange(state, config, draft);
  const adviceWorks =
    gap !== null && (gap.side === 'ask' ? draft.get.cash === 0 : draft.give.cash === 0);
  const rangeCash = range === null ? 0 : draft[range.field].cash;
  const rangeSet =
    range === null ? null : rangeCash < range.min ? range.min : Math.min(rangeCash, range.max);
  const groups = groupChanges(state, config, draft);
  const gains = groupGains(state, config, draft);
  const title = t('ui.trade.title', { nick: seatName(draft.to) });

  return (
    <div className="trade-card trade-draft" data-testid="trade-draft" ref={draftRef}>
      <DecisionCard
        tone="teal"
        icon={<Icon name="trade" />}
        title={title}
        label={title}
        close={{ label: t('ui.trade.cancel'), icon: <Icon name="close" />, onClick: onClose }}
        foot={
          <>
            {/* Clarity audit r1 H5: why «Надіслати» is grey sits right above it, not below the fold. */}
            {blocked && (
              <div className="trade-why" data-testid="trade-why">
                {check.problems.some((p) => p.kind === 'empty') && (
                  <p className="hint">{t('ui.trade.empty')}</p>
                )}
                {gap !== null && (
                  <p className="hint" data-testid="trade-unfair">
                    {!adviceWorks
                      ? t('ui.trade.unfairRule', {
                          pct: bpPercent(locale, config.trade.minReceiveBp),
                        })
                      : gap.side === 'ask'
                        ? t('ui.trade.unfairAsk', { amount: formatAmount(locale, gap.amount) })
                        : t('ui.trade.unfairGive', { amount: formatAmount(locale, gap.amount) })}
                  </p>
                )}
                {range !== null && rangeSet !== null && (
                  <p className="hint trade-range" data-testid="trade-range">
                    {t(range.field === 'give' ? 'ui.trade.rangeGive' : 'ui.trade.rangeGet', {
                      min: formatAmount(locale, range.min),
                      max: formatAmount(locale, range.max),
                    })}{' '}
                    <Button
                      variant="text"
                      data-testid="trade-range-set"
                      onClick={() =>
                        onChange({
                          ...draft,
                          [range.field]: { ...draft[range.field], cash: rangeSet },
                        })
                      }
                    >
                      {t('ui.trade.setCash', { amount: formatAmount(locale, rangeSet) })}
                    </Button>
                  </p>
                )}
                {check.problems.some((p) => p.kind === 'cashBothSides') && (
                  <p className="hint" data-testid="trade-cash-both">
                    {t('ui.trade.cashOneSide')}
                  </p>
                )}
                {check.problems.some((p) => p.kind === 'cash') && (
                  <p className="hint">{t('ui.trade.noCash')}</p>
                )}
                {repeat && (
                  <p className="hint" data-testid="trade-repeat">
                    {t('ui.trade.repeat')}
                  </p>
                )}
                {pair.used >= pair.limit && (
                  <p className="hint">
                    {t('ui.trade.pairLimit', {
                      nick: seatName(draft.to),
                      used: String(pair.used),
                      limit: String(pair.limit),
                    })}
                  </p>
                )}
                {state.lastRound && <p className="hint">{t('ui.trade.closed')}</p>}
              </div>
            )}
            {/* Clarity audit r3 M4: after «Змінити» the way back to the offer (and «Прийняти») is a word, not just ✕. */}
            {editing.counter !== null && (
              <Button variant="text" data-testid="trade-back" onClick={onClose}>
                {t('ui.trade.backToOffer')}
              </Button>
            )}
            <ContextButton
              className="trade-send"
              aria-disabled={busy || blocked || waitSec > 0}
              onClick={() => !blocked && !busy && waitSec === 0 && onSend()}
            >
              {waitSec > 0 ? t('ui.trade.sendIn', { n: String(waitSec) }) : t('ui.trade.send')}
            </ContextButton>
          </>
        }
      >
        {recipients.length > 1 && (
          <Segmented
            label={t('ui.trade.with')}
            value={String(draft.to)}
            options={recipients.map((s) => ({ value: String(s), label: seatName(s) }))}
            onChange={(v) =>
              onChange({
                from: draft.from,
                to: Number(v) as Seat,
                give: EMPTY_BUNDLE,
                get: EMPTY_BUNDLE,
              })
            }
            testId="trade-to"
          />
        )}
        {/* Clarity audit r3 M3: the picked holdings, named at the top, so a long list or the foot cannot hide them. */}
        {draft.give.cells.length + draft.get.cells.length > 0 && (
          <p className="trade-picked" data-testid="trade-picked">
            {draft.give.cells.map((c) => (
              <span key={`give-${c}`}>
                {t('ui.trade.pickedGive', {
                  name: name(c),
                  amount: formatAmount(
                    locale,
                    bundleValue(state, config, { ...EMPTY_BUNDLE, cells: [c] }),
                  ),
                })}
              </span>
            ))}
            {draft.get.cells.map((c) => (
              <span key={`get-${c}`}>
                {t('ui.trade.pickedGet', {
                  name: name(c),
                  amount: formatAmount(
                    locale,
                    bundleValue(state, config, { ...EMPTY_BUNDLE, cells: [c] }),
                  ),
                })}
              </span>
            ))}
          </p>
        )}
        <div className="trade-sides">
          {side('give', draft.from, draft.to)}
          {side('get', draft.to, draft.from)}
        </div>
        {/* Clarity audit r4 L9 (З422): no «(116,7 %)»; the sentence under it says who gives more. */}
        <p className="trade-values">
          <span className="hint" data-testid="trade-values">
            {t('ui.trade.values', {
              give: formatAmount(locale, check.giveValue),
              get: formatAmount(locale, check.getValue),
            })}
          </span>
          {fair && <span className="trade-fair">{t('ui.trade.fair')}</span>}
        </p>
        {/* Clarity audit r1 H5: «(136%)» was read either way; a sentence says who gives more. */}
        {check.giveValue + check.getValue > 0 && (
          <p className="hint" data-testid="trade-balance">
            {balanceText(t, locale, check.giveValue, check.getValue)}
          </p>
        )}
        {holdingValue !== null && (
          <p className="hint">
            {t('ui.trade.cap', {
              mult,
              amount: formatAmount(locale, priceCap(config, holdingValue)),
            })}
          </p>
        )}
        {groups.map((s) => (
          <p key={s} className="hint trade-warn">
            {t('ui.trade.groupWarn', { nick: seatName(s) })}
            {/* Clarity audit r4 M8 (D497): what a full group in someone else's hands means. */}
            {s !== draft.from && gains.includes(s) && (
              <>
                {' '}
                <strong className="trade-warn-why">{t('ui.trade.groupWhy')}</strong>
              </>
            )}
          </p>
        ))}
      </DecisionCard>
    </div>
  );
}
