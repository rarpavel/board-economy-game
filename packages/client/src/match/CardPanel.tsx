/**
 * Event cards (ux-spec-v2 §6.6, #55): the drawn card with its title, text and effect line (held ≥5 s), the choice
 * card with two equal options, the default one marked, a disabled option with its reason, «Веде в борг» on a payment
 * over cash, and «Торги на площі» asking which holding to put up. Others see the same card without the buttons.
 * The global event shows as a banner with its effect until the end of next round.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { ClientIntent } from '@rollisle/protocol';
import type { SkinManifest } from '@rollisle/skins';
import { playerOfSeat, type Config, type State } from '../board/model.ts';
import { formatAmount, type Locale, type Translate } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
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
  type EffectLine,
} from './cards.ts';
import { SkinArt } from '../skin/SkinArt.tsx';
import { skinCellName } from './buyCard.ts';
import { bpPercent } from './roleText.ts';
import { TimerRing } from './TimerRing.tsx';
import { nominalOf } from './trade.ts';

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
function CardFace({
  id,
  skin,
  children,
}: {
  id: string;
  skin: SkinManifest | null;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const title = t(cardKey(id, 'title'));
  const text = t(cardKey(id, 'text'));
  const same = text.replace(/\.$/, '') === title;
  return (
    <>
      <SkinArt id={skin?.cards[id]?.art} className="card-art" />
      <h2>{title}</h2>
      {!same && <p>{text}</p>}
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

export function CardPanel({ session, send, drawn, skin = null }: CardPanelProps) {
  const { t, locale } = useI18n();
  const state = session.state;
  const config = session.welcome?.config ?? null;
  const me = session.welcome?.seat ?? null;
  if (state === null || config === null) return null;

  const choice = state.cardChoice;
  const global = state.globalEvent;
  const globalDef = global === null ? null : cardDef(config, global.cardId);
  const globalLine = globalDef === null ? null : effectLine(globalDef.effect, state.round);

  return (
    <>
      {global !== null && (
        <p className="global-banner" data-testid="global-event" role="status">
          <strong>{t(cardKey(global.cardId, 'title'))}</strong>
          {globalLine !== null && <> · {effectText(t, locale, globalLine, skin)}</>} ·{' '}
          {t('ui.card.lasting')}
        </p>
      )}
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
        />
      ) : (
        drawn !== null && <DrawnView drawn={drawn} config={config} skin={skin} />
      )}
    </>
  );
}

function DrawnView({
  drawn,
  config,
  skin,
}: {
  drawn: DrawnCard;
  config: Config;
  skin: SkinManifest | null;
}) {
  const { t, locale } = useI18n();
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
  return (
    <section className="rl-card event-card" data-testid="event-card" data-card={drawn.card}>
      <DeckBadge deck={deckName(skin, locale, def.scope)}>
        {t('ui.card.round', { n: String(drawn.round) })}
      </DeckBadge>
      <CardFace id={drawn.card} skin={skin}>
        {line !== null && <p className="effect">{effectText(t, locale, line, skin)}</p>}
        {drawn.seat !== null && <p className="hint">{playerOfSeat(drawn.seat)}</p>}
      </CardFace>
    </section>
  );
}

interface ChoiceProps {
  readonly session: RoomSession;
  readonly state: State;
  readonly config: Config;
  readonly mine: boolean;
  readonly send: (action: ClientIntent) => void;
  readonly deck: string | null;
  readonly skin: SkinManifest | null;
}

function ChoiceCard({ session, state, config, mine, send, deck, skin }: ChoiceProps) {
  const { t, locale } = useI18n();
  const [sent, setSent] = useState(false);
  const [picking, setPicking] = useState(false);
  const [timersAt, setTimersAt] = useState(() => performance.now());
  useEffect(() => setSent(false), [session.lastRejection]);
  useEffect(() => setTimersAt(performance.now()), [session.timers]);

  const choice = state.cardChoice;
  const def = choice === null ? null : cardDef(config, choice.cardId);
  if (choice === null || def === null || def.effect.type !== 'choice') return null;
  const { options, timeoutPick } = def.effect;
  const cash = state.seats.find((s) => s.seat === choice.seat)?.cash ?? 0;
  const deadline = session.timers?.deadlines.find((d) => d.scope === 'cardChoice');
  const choose = (option: 0 | 1, cell?: number): void => {
    if (sent) return;
    setSent(true);
    send(
      cell === undefined ? { type: 'CARD_CHOOSE', option } : { type: 'CARD_CHOOSE', option, cell },
    );
  };
  const square = options[0].type === 'auctionOwnWithBonus' ? options[0] : null;

  return (
    <section
      className={mine ? 'rl-card event-card choice' : 'rl-card event-card small'}
      data-testid="choice-card"
      data-card={choice.cardId}
    >
      <header>
        <DeckBadge deck={deck}>{t('ui.card.choose')}</DeckBadge>
        {mine && deadline !== undefined && (
          <TimerRing msLeft={deadline.msLeft} receivedAt={timersAt} sound="warn" />
        )}
      </header>
      <CardFace id={choice.cardId} skin={skin} />
      {!mine && <p className="hint">{playerOfSeat(choice.seat)}</p>}
      {mine && picking && square !== null ? (
        <ul className="square-cells" data-testid="square-cells">
          {squareCells(state, config, choice.seat).map((c) => {
            const cap = squareCap(config, nominalOf(config, c) ?? 0, square.maxBidBp);
            return (
              <li key={c}>
                <button type="button" aria-disabled={sent} onClick={() => choose(0, c)}>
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
                    aria-disabled={sent || off}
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
                      option === timeoutPick ? t('ui.card.default') : null,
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
          </div>
        )
      )}
    </section>
  );
}
