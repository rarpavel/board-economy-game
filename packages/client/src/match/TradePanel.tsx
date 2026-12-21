/**
 * Grey trades (ux-spec-v2 §6.7, #53): a draft with «Даєш» / «Отримуєш», at most one holding a side plus cash, the
 * «віддаєш · отримуєш (%)» line, the 67% rule, the price cap and the pair limit; one outgoing offer with «Скасувати»;
 * incoming offers with «Прийняти / Відхилити / Змінити», and a second tap when the trade completes or breaks a group
 * (M06b). Holdings show as their cell number until skin names land.
 */
import { onHintAction } from './hintAction.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ClientIntent } from '@rollisle/protocol';
import type { SkinManifest } from '@rollisle/skins';
import type { Config, State } from '../board/model.ts';
import { formatAmount, type Locale, type Translate } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useSeatName } from './seatNames.ts';
import type { RoomSession } from '../net/session.ts';
import { bpPercent } from './roleText.ts';
import { skinCellName } from './buyCard.ts';
import { cellName } from './CardPanel.tsx';
import {
  EMPTY_BUNDLE,
  acceptWait,
  bundleValue,
  checkDraft,
  groupChanges,
  nominalOf,
  pairLimit,
  priceCap,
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
}

interface Editing {
  readonly draft: Draft;
  /** Set when the draft answers an incoming offer (TRADE_COUNTER). */
  readonly counter: Offer | null;
}

export function TradePanel({ session, send, skin = null, beside = null }: TradePanelProps) {
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  const state = session.state;
  const config = session.welcome?.config ?? null;
  const me = (session.welcome?.seat ?? null) as Seat | null;
  const [editing, setEditing] = useState<Editing | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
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
            get: { ...EMPTY_BUNDLE, cells: [h.cell] },
          },
          counter: null,
        });
      }),
    [me],
  );

  useEffect(() => setSentAt(null), [state?.seq, session.lastRejection]);

  if (state === null || config === null || me === null || state.status !== 'playing') {
    return beside === null ? null : <div className="trade-open">{beside}</div>;
  }
  const mine = state.seats.find((s) => s.seat === me);
  if (mine === undefined || mine.status !== 'active') {
    return beside === null ? null : <div className="trade-open">{beside}</div>;
  }

  const busy = sentAt !== null && sentAt === state.seq;
  const act = (action: ClientIntent): void => {
    if (busy) return;
    setSentAt(state.seq);
    send(action);
  };
  const name: CellNamer = (cell) => skinCellName(skin, cell, locale) ?? cellName(t, cell);
  const offers = Object.values(state.trades);
  const outgoing = offers.filter((o) => o.from === me);
  const incoming = offers.filter((o) => o.to === me);
  const others = state.seats.filter((s) => s.seat !== me && s.status === 'active');

  const startDraft = (to: Seat): void =>
    setEditing({ draft: { from: me, to, give: EMPTY_BUNDLE, get: EMPTY_BUNDLE }, counter: null });
  const first = others[0];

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
        <div key={o.id} className="rl-card trade-card" data-testid="trade-outgoing">
          <h3>{t('ui.trade.sent', { nick: seatName(o.to) })}</h3>
          <OfferTerms offer={o} viewer={me} state={state} config={config} name={name} />
          <p className="status">
            {t('ui.trade.waiting')} ·{' '}
            <button
              type="button"
              className="link"
              aria-disabled={busy}
              onClick={() => act({ type: 'TRADE_CANCEL', offerId: o.id })}
            >
              {t('ui.trade.cancel')}
            </button>
          </p>
        </div>
      ))}
      {editing === null && outgoing.length === 0 && first !== undefined ? (
        <div className="trade-open">
          <button
            type="button"
            data-key="trade"
            aria-disabled={state.lastRound}
            aria-describedby={state.lastRound ? 'trades-closed' : undefined}
            onClick={() => !state.lastRound && startDraft(first.seat)}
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
          onChange={(draft) => setEditing({ ...editing, draft })}
          onClose={() => setEditing(null)}
          onSend={() => {
            const { draft, counter } = editing;
            const give = { ...draft.give, cells: [...draft.give.cells] };
            const get = { ...draft.get, cells: [...draft.get.cells] };
            setEditing(null);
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

function holdingLabel(config: Config, locale: Locale, name: CellNamer, cell: number): string {
  return `${name(cell)} · ${formatAmount(locale, nominalOf(config, cell) ?? 0)}`;
}

/** The pass card as a trade item: its skin name and the value it counts for (D34: the fine). */
function passLabel(t: Translate, config: Config, locale: Locale): string {
  return `${t('term.pass')} · ${formatAmount(locale, config.jailFine)}`;
}

function BundleText({ b, config, name }: { b: Bundle; config: Config; name: CellNamer }) {
  const { t, locale } = useI18n();
  const parts = [...b.cells.map((c) => holdingLabel(config, locale, name, c))];
  if (b.jailPass === 1) parts.push(passLabel(t, config, locale));
  if (b.cash > 0) parts.push(formatAmount(locale, b.cash));
  return <span>{parts.join(' + ')}</span>;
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
            <BundleText b={give} config={config} name={name} />
          </dd>
        </div>
        <div>
          <dt>{t('ui.trade.get')}</dt>
          <dd>
            <BundleText b={get} config={config} name={name} />
          </dd>
        </div>
      </dl>
      <p className="hint">
        {t('ui.trade.values', {
          give: formatAmount(locale, gv),
          get: formatAmount(locale, tv),
          pct: gv === 0 ? '—' : bpPercent(locale, Math.floor((10000 * tv) / gv)),
        })}
      </p>
    </div>
  );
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
  return (
    <div
      className="rl-card trade-card incoming"
      data-testid="trade-incoming"
      role="group"
      aria-labelledby={`trade-${offer.id}`}
    >
      <h3 id={`trade-${offer.id}`}>{t('ui.trade.incoming', { nick: seatName(offer.from) })}</h3>
      {offer.version > 1 && <p className="hint">{t('ui.trade.changed')}</p>}
      <OfferTerms offer={offer} viewer={offer.to} state={state} config={config} name={name} />
      {groups.map((s) => (
        <p key={s} className="hint">
          {t('ui.trade.groupWarn', { nick: seatName(s) })}
        </p>
      ))}
      {wait?.kind === 'auction' && <p className="hint">{t('ui.trade.afterAuction')}</p>}
      {wait?.kind === 'debt' && (
        <p className="hint">{t('ui.trade.debtWait', { nick: seatName(wait.debtor) })}</p>
      )}
      <div className="trade-actions">
        <button
          type="button"
          className="primary"
          aria-disabled={busy || blocked}
          onClick={() => !blocked && onAccept()}
        >
          {confirming ? t('ui.trade.confirm') : t('ui.trade.accept')}
        </button>
        <button type="button" aria-disabled={busy || state.lastRound} onClick={onCounter}>
          {t('ui.trade.counter')}
        </button>
        <button type="button" className="secondary far" aria-disabled={busy} onClick={onReject}>
          {t('ui.trade.reject')}
        </button>
      </div>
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
}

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
}: DraftProps) {
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  // Issue 105: on a phone the draft opens below the board; it comes into view once, when it opens.
  const draftRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    draftRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const { draft } = editing;
  const check = checkDraft(state, config, draft);
  const pair = pairLimit(state, config, draft.from, draft.to);
  const minPct = bpPercent(locale, config.trade.minReceiveBp);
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
    return (
      <fieldset className="trade-side">
        <legend id={id}>{t(key === 'give' ? 'ui.trade.give' : 'ui.trade.get')}</legend>
        <div className="trade-cells">
          {cells.map((c) => {
            const picked = b.cells.includes(c);
            const locked = !picked && b.cells.length >= 1;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={picked}
                aria-disabled={locked}
                aria-describedby={locked ? `${id}-one` : undefined}
                data-cell={c}
                onClick={() => {
                  if (locked) return;
                  set({ ...b, cells: picked ? [] : [c] });
                }}
              >
                {holdingLabel(config, locale, name, c)}
              </button>
            );
          })}
          {(b.jailPass === 1 || (passes(owner) === 1 && passes(other) === 0)) && (
            // D34: the pass card of the hold is an item of a trade, at the fine's value.
            <button
              type="button"
              aria-pressed={b.jailPass === 1}
              data-testid={`${id}-pass`}
              onClick={() => set({ ...b, jailPass: b.jailPass === 1 ? 0 : 1 })}
            >
              {passLabel(t, config, locale)}
            </button>
          )}
        </div>
        {b.cells.length >= 1 && cells.length > 1 && (
          <span id={`${id}-one`} className="hint">
            {t('ui.trade.oneHolding')}
          </span>
        )}
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={cash(owner)}
          step={1}
          aria-labelledby={id}
          data-testid={`${id}-cash`}
          value={b.cash}
          onChange={(e) => {
            const n = Math.max(0, Math.min(cash(owner), Math.trunc(Number(e.target.value) || 0)));
            set({ ...b, cash: n });
          }}
        />
      </fieldset>
    );
  };
  const holding = [...draft.give.cells, ...draft.get.cells][0];
  const holdingValue =
    holding === undefined
      ? null
      : bundleValue(state, config, { ...EMPTY_BUNDLE, cells: [holding] });
  const blocked = check.problems.length > 0;

  return (
    <div className="rl-card trade-card trade-draft" data-testid="trade-draft" ref={draftRef}>
      {recipients.length > 1 && (
        <div className="trade-to" role="radiogroup">
          {recipients.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={s === draft.to}
              onClick={() =>
                onChange({ from: draft.from, to: s, give: EMPTY_BUNDLE, get: EMPTY_BUNDLE })
              }
            >
              {seatName(s)}
            </button>
          ))}
        </div>
      )}
      <div className="trade-sides">
        {side('give', draft.from, draft.to)}
        {side('get', draft.to, draft.from)}
      </div>
      <p className="hint" data-testid="trade-values">
        {t('ui.trade.values', {
          give: formatAmount(locale, check.giveValue),
          get: formatAmount(locale, check.getValue),
          pct: check.percent === null ? '—' : `${check.percent}%`,
        })}
      </p>
      {holdingValue !== null && (
        <p className="hint">
          {t('ui.trade.cap', {
            mult,
            amount: formatAmount(locale, priceCap(config, holdingValue)),
          })}
        </p>
      )}
      {check.problems.some((p) => p.kind === 'unfair') && (
        <p className="hint" data-testid="trade-unfair">
          {t('ui.trade.unfair', { pct: minPct })}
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
      <div className="trade-actions">
        <button
          type="button"
          className="primary"
          aria-disabled={busy || blocked}
          onClick={() => !blocked && !busy && onSend()}
        >
          {t('ui.trade.send')}
        </button>
        <button type="button" className="secondary far" onClick={onClose}>
          {t('ui.trade.cancel')}
        </button>
      </div>
    </div>
  );
}
