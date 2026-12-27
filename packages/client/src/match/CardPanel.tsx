/**
 * Event cards (ux-spec-v2 §6.6, #55): the drawn card with its title, text and effect line (held ≥5 s), the choice
 * card with two equal options, the default one marked, a disabled option with its reason, «Веде в борг» on a payment
 * over cash, and «Торги на площі» asking which holding to put up. Others see the same card without the buttons.
 * The global event shows as a banner with its effect until the end of next round.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ClientIntent } from '@rollisle/protocol';
import type { SkinManifest } from '@rollisle/skins';
import type { Config, State } from '../board/model.ts';
import { formatAmount, type Locale, type Translate } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useSeatName } from './seatNames.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { FALLBACK_SKIN_TERMS } from '../i18n/skinFallback.ts';
import type { RoomSession } from '../net/session.ts';
import {
  cardDef,
  disabledReason,
  effectLine,
  optionValues,
  squareCap,
  squareCells,
  type CardEffect,
  type EffectLine,
} from './cards.ts';
import { SkinArt } from '../skin/SkinArt.tsx';
import { DecisionCard } from '../ui/hud/index.ts';
import { SeatPortrait } from './SeatPortrait.tsx';
import { Icon } from '../ui/icon/index.ts';
import './cards-v2.css';
import { skinCellName } from './buyCard.ts';
import { bpPercent } from './roleText.ts';
import { TimerRing } from './TimerRing.tsx';
import { nominalOf } from './trade.ts';
import { useReceivedAt } from './useReceivedAt.ts';
import { focusIfFree } from '../plan/matchKeys.ts';

type Seat = State['seats'][number]['seat'];

/** A card someone drew, from the event queue. */
export interface DrawnCard {
  /** Seq of the action that drew it; the card's own move shares it. */
  readonly seq?: number;
  readonly card: string;
  readonly seat: Seat | null;
  readonly round: number;
  /** #13 (D141): the spare die, known once the card's move arrives; its line shows only then. */
  readonly die?: number;
}

/**
 * #13 (D141): the move of the drawing seat in the same action as the card is its spare die. The seq check keeps a
 * later roll from filling it when the queue jumped past the card's own move.
 */
export function withSpareDie(
  drawn: DrawnCard | null,
  seq: number,
  seat: Seat,
  steps: number,
  config: Config,
): DrawnCard | null {
  if (drawn === null || drawn.die !== undefined || drawn.seat !== seat || drawn.seq !== seq)
    return drawn;
  return cardDef(config, drawn.card)?.effect.type === 'extraDie' ? { ...drawn, die: steps } : drawn;
}

/** Catalogue key of a card string (`card.N.title|text|opt1|opt2`). */
export function cardKey(id: string, part: 'title' | 'text' | 'opt1' | 'opt2'): MessageKey {
  const key = `card.${id}.${part}`;
  if (FALLBACK_SKIN_TERMS.uk[key] === undefined) throw new Error(`no copy for ${key}`);
  return `card.${id}.${part}`;
}

/** A cell's name from the room's pack; before it loads, the start's term or the cell's number. */
export function cellName(
  t: Translate,
  cell: number,
  skin: SkinManifest | null = null,
  locale: Locale = 'uk',
): string {
  return skinCellName(skin, cell, locale) ?? (cell === 0 ? t('term.start') : String(cell));
}

function multText(locale: Locale, bp: number): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(bp / 10000);
}

export function effectText(
  t: Translate,
  locale: Locale,
  line: EffectLine,
  skin: SkinManifest | null = null,
): string {
  switch (line.key) {
    case 'ui.card.gain':
    case 'ui.card.pay':
      return t(line.key, { amount: formatAmount(locale, line.amount) });
    case 'ui.card.shift':
    case 'ui.card.extraDie':
      return t(line.key, { n: line.n });
    case 'ui.card.moveTo':
      return t(line.key, { cell: cellName(t, line.cell, skin, locale) });
    case 'ui.card.skip':
      return t(line.key);
    case 'ui.card.discount':
    case 'ui.card.globalUpgrade':
      return t(line.key, { pct: bpPercent(locale, line.bp) });
    case 'ui.card.squareAuction':
      return t(line.key, {
        amount: formatAmount(locale, line.amount),
        'rules.squareBonusPct': bpPercent(locale, line.bp),
      });
    case 'ui.card.globalInfraMult':
    case 'ui.card.globalPropMult':
      return t(line.key, { mult: multText(locale, line.bp) });
    case 'ui.card.globalPay':
      return t(line.key, {
        pct: bpPercent(locale, line.bp),
        amount: formatAmount(locale, line.amount),
      });
    case 'ui.card.globalGet':
      return t(line.key, { amount: formatAmount(locale, line.amount) });
  }
}

/**
 * The pack's art, title and text; when title and text say the same (G2, G3, G4, G6, #11) only the title shows
 * (texts-v1 §5.6).
 */
/** A card's text, or null when it says the same as the title (G2, G3, G4, G6, #11; texts-v1 §5.6). */
function cardText(t: Translate, id: string): string | null {
  const text = t(cardKey(id, 'text'));
  return text.replace(/\.$/, '') === t(cardKey(id, 'title')) ? null : text;
}

/**
 * Scenario audit r3 group 7 M-6: what the player's own event card does, for the screen reader after its title; null for
 * an unknown card or one whose text is its title.
 */
export function drawnCardText(t: Translate, id: unknown): string | null {
  try {
    return cardText(t, String(id));
  } catch {
    return null;
  }
}

function useCardText(id: string): { title: string; text: string | null } {
  const { t } = useI18n();
  return { title: t(cardKey(id, 'title')), text: cardText(t, id) };
}

function CardFace({
  id,
  skin,
  badge,
  children,
}: {
  id: string;
  skin: SkinManifest | null;
  badge: ReactNode;
  children?: ReactNode;
}) {
  const { title, text } = useCardText(id);
  return (
    <>
      <SkinArt id={skin?.cards[id]?.art} className="card-art" />
      {badge}
      <h2>{title}</h2>
      {text !== null && <p>{text}</p>}
      {children}
    </>
  );
}

export interface CardPanelProps {
  readonly session: RoomSession;
  readonly send: (action: ClientIntent) => void;
  readonly drawn: DrawnCard | null;
  /** Skin pack for the deck names (#84); null until it loads. */
  readonly skin?: SkinManifest | null;
  /** The global event shows elsewhere (the phone's HUD, `GlobalBanner`), not here. */
  readonly globalApart?: boolean;
  /** Round 2 fix C1: `session.state` is the picture before the board's play; the choice's buttons wait for it. */
  readonly held?: boolean;
  /** Re-audit game feel M7: the held choice card is going out. */
  readonly leaving?: boolean;
}

/** Deck badge of a card (#92 part c, mockups E01/E02): «Чутки · раунд 4», «Чутки · вибери». */
function DeckBadge({ deck, children }: { deck: string | null; children: string }) {
  return (
    <span className="rl-grp deck" data-testid="deck-badge">
      {deck === null ? children : `${deck} · ${children}`}
    </span>
  );
}

function deckName(
  skin: SkinManifest | null,
  locale: Locale,
  scope: 'personal' | 'global',
): string | null {
  if (skin === null) return null;
  const key = scope === 'global' ? 'term.islandEvent' : 'term.deck';
  return skin.locales[locale]?.[key] ?? skin.terms[key];
}

export function CardPanel({
  session,
  send,
  drawn,
  skin = null,
  globalApart = false,
  held = false,
  leaving = false,
}: CardPanelProps) {
  const { locale } = useI18n();
  const state = session.state;
  const config = session.welcome?.config ?? null;
  const me = session.welcome?.seat ?? null;
  if (state === null || config === null) return null;

  const choice = state.cardChoice;

  return (
    <>
      {!globalApart && <GlobalBanner session={session} skin={skin} />}
      {choice !== null ? (
        <ChoiceCard
          key={`${choice.seat}:${choice.cardId}:${state.seq}`}
          session={session}
          state={state}
          config={config}
          mine={choice.seat === me}
          send={send}
          deck={deckName(skin, locale, 'personal')}
          skin={skin}
          held={held}
          leaving={leaving}
        />
      ) : (
        drawn !== null && (
          // A new draw is a new card: the flip and the 5 s strip start again (the spare die keeps the same card).
          <DrawnView
            key={`${drawn.seq ?? ''}:${drawn.card}:${drawn.round}:${drawn.seat ?? ''}`}
            drawn={drawn}
            config={config}
            skin={skin}
            me={me}
          />
        )
      )}
    </>
  );
}

/**
 * The island's global event with its effect until the end of next round. Round 2 (u2 M3, plan decision 4): on a phone
 * it is a line of the HUD, not a card of the slot, so it neither moves with the cards nor pushes the dock.
 */
export function GlobalBanner({
  session,
  skin = null,
  className = 'global-banner',
}: {
  readonly session: RoomSession;
  readonly skin?: SkinManifest | null;
  readonly className?: string;
}) {
  const { t, locale } = useI18n();
  const state = session.state;
  const config = session.welcome?.config ?? null;
  const global = state?.globalEvent ?? null;
  if (state === null || config === null || global === null) return null;
  const def = cardDef(config, global.cardId);
  const line = def === null ? null : effectLine(def.effect, state.round);
  return (
    <p className={className} data-testid="global-event" role="status">
      <strong>{t(cardKey(global.cardId, 'title'))}</strong>
      {line !== null && <> · {effectText(t, locale, line, skin)}</>} · {t('ui.card.lasting')}
    </p>
  );
}

function DrawnView({
  drawn,
  config,
  skin,
  me,
}: {
  drawn: DrawnCard;
  config: Config;
  skin: SkinManifest | null;
  me: number | null;
}) {
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  const def = cardDef(config, drawn.card);
  if (def === null) return null;
  // A choice card's line comes from the option taken; #13's die shows with its move.
  const line =
    def.effect.type === 'extraDie'
      ? drawn.die === undefined
        ? null
        : ({ key: 'ui.card.extraDie', n: drawn.die } as const)
      : def.effect.type === 'choice'
        ? null
        : effectLine(def.effect, drawn.round);
  // S3 (plan screen «Картка події»): a dealt card with its art on top, flipped in (G7), the effect as a token and a strip
  // that runs out while the card is held (MatchScreen CARD_MS).
  return (
    <section
      className="rl2-card event-card face"
      data-testid="event-card"
      data-card={drawn.card}
      data-tone={line === null ? undefined : lineTone(line)}
    >
      <CardFace
        id={drawn.card}
        skin={skin}
        badge={
          <DeckBadge deck={deckName(skin, locale, def.scope)}>
            {t('ui.card.round', { n: String(drawn.round) })}
          </DeckBadge>
        }
      >
        {line !== null && <p className="effect">{effectText(t, locale, line, skin)}</p>}
        {drawn.seat !== null && (
          <p className="hint who">
            <SeatPortrait seat={drawn.seat} size="sm" />
            {drawn.seat === me ? t('ui.hud.you') : seatName(drawn.seat)}
          </p>
        )}
      </CardFace>
      <span className="event-life" aria-hidden="true" />
    </section>
  );
}

/** Colour of the effect token: money in, money out, or neutral. */
function lineTone(line: EffectLine): 'plus' | 'minus' | undefined {
  if (line.key === 'ui.card.gain' || line.key === 'ui.card.globalGet') return 'plus';
  if (line.key === 'ui.card.pay' || line.key === 'ui.card.globalPay') return 'minus';
  return undefined;
}

interface ChoiceProps {
  readonly session: RoomSession;
  readonly state: State;
  readonly config: Config;
  readonly mine: boolean;
  readonly send: (action: ClientIntent) => void;
  readonly deck: string | null;
  readonly skin: SkinManifest | null;
  readonly held: boolean;
  readonly leaving: boolean;
}

function ChoiceCard({
  session,
  state,
  config,
  mine,
  send,
  deck,
  skin,
  held,
  leaving,
}: ChoiceProps) {
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  const [sent, setSent] = useState(false);
  const [picking, setPicking] = useState(false);
  const timersAt = useReceivedAt(session.timers);
  useEffect(() => setSent(false), [session.lastRejection]);

  const choice = state.cardChoice;
  // Scenario audit r2 group 7 M-4 (UX v2 §7.3, as the auction's З40): the player's own choice takes free focus to its
  // heading once, so its two options are the next Tab stops (it was 17 Tab away). Never an option itself (a reflex
  // Enter must not choose), never from a player who is typing or reading elsewhere, never from the phone's queue.
  const heading = useRef<HTMLSpanElement>(null);
  const focusedFor = useRef<string | null>(null);
  const focusKey = choice !== null && mine && !held ? `${choice.seat}:${choice.cardId}` : null;
  useEffect(() => {
    if (focusKey === null || focusedFor.current === focusKey) return;
    // A card waiting in the phone's queue takes focus once it comes to the front, checked a few times a second.
    let poll: number | undefined;
    const tryFocus = (): boolean => {
      const el = heading.current;
      if (el === null || el.closest('[data-queued]') !== null) return false;
      focusedFor.current = focusKey;
      focusIfFree(document, el);
      return true;
    };
    const id = requestAnimationFrame(() => {
      if (tryFocus()) return;
      poll = window.setInterval(() => {
        if (tryFocus()) window.clearInterval(poll);
      }, 250);
    });
    return () => {
      cancelAnimationFrame(id);
      window.clearInterval(poll);
    };
  }, [focusKey]);

  const def = choice === null ? null : cardDef(config, choice.cardId);
  if (choice === null || def === null || def.effect.type !== 'choice') return null;
  const { options, timeoutPick } = def.effect;
  const chooser = state.seats.find((s) => s.seat === choice.seat);
  const cash = chooser?.cash ?? 0;
  const deadline = session.timers?.deadlines.find((d) => d.scope === 'cardChoice');
  const choose = (option: 0 | 1, cell?: number): void => {
    if (sent || held) return;
    setSent(true);
    send(
      cell === undefined ? { type: 'CARD_CHOOSE', option } : { type: 'CARD_CHOOSE', option, cell },
    );
  };
  const square = options[0].type === 'auctionOwnWithBonus' ? options[0] : null;

  const face = { title: t(cardKey(choice.cardId, 'title')), text: cardText(t, choice.cardId) };
  const badge = deck === null ? t('ui.card.choose') : `${deck} · ${t('ui.card.choose')}`;
  // S3: the choice is a decision card v2 in honey with the deck chip over the title; the art and text in its body.
  return (
    <DecisionCard
      className={`${mine ? 'event-card choice' : 'event-card small'}${leaving ? ' leaving' : ''}`}
      testId="choice-card"
      label={face.title}
      tone="honey"
      icon={<Icon name="star" />}
      kicker={<span data-testid="deck-badge">{badge}</span>}
      title={
        <span ref={heading} tabIndex={-1}>
          {face.title}
        </span>
      }
    >
      {/* Round 2 fix H17: another seat's choice is a compact row (who, «думає…»), not the full card for seconds. */}
      {mine && (
        <div className="choice-top">
          <SkinArt id={skin?.cards[choice.cardId]?.art} className="card-art" />
          {face.text !== null && <p>{face.text}</p>}
          {!held && deadline !== undefined && (
            <TimerRing msLeft={deadline.msLeft} receivedAt={timersAt} sound="warn" />
          )}
        </div>
      )}
      {!mine && (
        <p className="hint who">
          <SeatPortrait seat={choice.seat} size="sm" />
          {seatName(choice.seat)}
          <span className="thinking">{t('ui.hud.thinking')}</span>
        </p>
      )}
      {mine && picking && square !== null ? (
        <ul className="square-cells" data-testid="square-cells">
          {squareCells(state, config, choice.seat).map((c) => {
            const cap = squareCap(config, nominalOf(config, c) ?? 0, square.maxBidBp);
            return (
              <li key={c}>
                <button type="button" aria-disabled={sent || held} onClick={() => choose(0, c)}>
                  {cellName(t, c, skin, locale)} ·{' '}
                  {effectText(t, locale, {
                    key: 'ui.card.squareAuction',
                    amount: cap,
                    bp: square.bonusBp,
                  })}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        mine && (
          <div className="choice-options">
            {options.map((effect, k) => {
              const option = k as 0 | 1;
              const off = choice.disabled.includes(option);
              const reason = off ? disabledReason(effect, state) : null;
              const v = optionValues(effect, state.round);
              const label = t(cardKey(choice.cardId, k === 0 ? 'opt1' : 'opt2'), {
                amount: v.amount === undefined ? '' : formatAmount(locale, v.amount),
                cell: v.cell === undefined ? '' : cellName(t, v.cell, skin, locale),
                'term.pass': t('term.pass'),
              });
              const intoDebt = effect.type === 'payBank' && (v.amount ?? 0) > cash;
              const id = `choice-${k}`;
              return (
                <div key={k} className="choice-option">
                  <button
                    type="button"
                    aria-disabled={sent || held || off}
                    aria-describedby={`${id}-note`}
                    onClick={() => {
                      if (off) return;
                      if (option === 0 && square !== null) setPicking(true);
                      else choose(option);
                    }}
                  >
                    {label}
                  </button>
                  <span id={`${id}-note`} className="hint">
                    {[
                      optionWhat(t, locale, effect, v, skin),
                      passStartLine(t, locale, effect, chooser, config, skin),
                      reason === 'hasPass' ? t('ui.card.hasPass') : null,
                      reason === 'lastRound' ? t('ui.card.lastRoundClosed') : null,
                      intoDebt ? t('ui.card.intoDebt') : null,
                    ]
                      .filter((x) => x !== null)
                      .join(' · ')}
                  </span>
                </div>
              );
            })}
            {/* Scenario audit r1 group 5 H3: which option the time picks, named, and only when time runs. */}
            {deadline !== undefined && options[timeoutPick] !== undefined && (
              <p className="hint" data-testid="choice-default">
                {t('ui.card.defaultOpt', {
                  label: t(cardKey(choice.cardId, timeoutPick === 0 ? 'opt1' : 'opt2'), {
                    amount: formatOptAmount(locale, options[timeoutPick], state.round),
                    cell: optCell(t, options[timeoutPick], state.round, skin, locale),
                    'term.pass': t('term.pass'),
                  }),
                })}
              </p>
            )}
          </div>
        )
      )}
    </DecisionCard>
  );
}

function formatOptAmount(locale: Locale, effect: CardEffect | undefined, round: number): string {
  const v = effect === undefined ? {} : optionValues(effect, round);
  return v.amount === undefined ? '' : formatAmount(locale, v.amount);
}

function optCell(
  t: Translate,
  effect: CardEffect | undefined,
  round: number,
  skin: SkinManifest | null,
  locale: Locale,
): string {
  const v = effect === undefined ? {} : optionValues(effect, round);
  return v.cell === undefined ? '' : cellName(t, v.cell, skin, locale);
}

/**
 * Scenario audit r2 group 5 M1: a move that passes «Старт» says so with its bonus, so «Додому» is not read as worth
 * less than «Лишитися» (engine `move`: going past or onto cell 0 from behind pays it, the traveler gets more).
 */
function passStartLine(
  t: Translate,
  locale: Locale,
  effect: CardEffect,
  seat: State['seats'][number] | undefined,
  config: Config,
  skin: SkinManifest | null,
): string | null {
  if (effect.type !== 'moveTo' || seat === undefined || effect.cell >= seat.position) return null;
  const role = seat.role === null ? undefined : config.roles[seat.role];
  const extra = role?.id === 'traveler' ? role.passStartExtra : 0;
  return t('ui.card.what.passStart', {
    'cell.0': cellName(t, 0, skin, locale),
    amount: formatAmount(locale, config.passStartBonus + extra),
  });
}

/**
 * Scenario audit r1 group 5 H3, group 2 M3: what an option of an event card does, in a few words under its button
 * («Зберегти: Довідка» → what a pass is for; «Виставити власність» → who bids and what comes back).
 */
function optionWhat(
  t: Translate,
  locale: Locale,
  effect: CardEffect,
  v: { readonly amount?: number; readonly cell?: number },
  skin: SkinManifest | null,
): string | null {
  switch (effect.type) {
    case 'jailPass':
      return t('ui.card.what.pass', { 'term.pass': t('term.pass'), 'term.jail': t('term.jail') });
    case 'moveTo':
      return v.cell === undefined
        ? null
        : t('ui.card.what.moveTo', { cell: cellName(t, v.cell, skin, locale) });
    case 'bankPays':
      return v.amount === undefined
        ? null
        : t('ui.card.what.gain', { amount: formatAmount(locale, v.amount) });
    case 'payBank':
      return v.amount === undefined
        ? null
        : t('ui.card.what.pay', { amount: formatAmount(locale, v.amount) });
    case 'skipNextTurn':
      return t('ui.card.skip');
    case 'auctionOwnWithBonus':
      return t('ui.card.what.square', { pct: bpPercent(locale, effect.bonusBp) });
    default:
      return null;
  }
}
