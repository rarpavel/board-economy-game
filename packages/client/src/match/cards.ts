/**
 * Event cards for the grey client (ux-spec-v2 §6.6, texts-v1 §5.6, #55): the effect line and choice options with
 * the numbers the engine would use (×R for round-scaled cards: bank pays round down, the player pays round up), why
 * a disabled option is off, and the cells «Торги на площі» can put up.
 */
import type { Config, State } from '../board/model.ts';

export type CardEffect = Config['deck'][number]['effect'];

export type CardId = Config['deck'][number]['id'];
type Seat = State['seats'][number]['seat'];

/** R = min(2, 1 + (round − 1) / 10), as tenths (spec §8). */
function roundTenths(round: number): number {
  return Math.min(20, 10 + round - 1);
}

export function scaledAmount(amount: number, round: number, up: boolean): number {
  const n = amount * roundTenths(round);
  return up ? Math.ceil(n / 10) : Math.floor(n / 10);
}

export function cardDef(config: Config, id: string): Config['deck'][number] | null {
  return config.deck.find((c) => c.id === id) ?? null;
}

/** One line of effect text: a message key and its values (numbers already formatted by the caller). */
export type EffectLine =
  | { readonly key: 'ui.card.gain' | 'ui.card.pay'; readonly amount: number }
  | { readonly key: 'ui.card.shift' | 'ui.card.extraDie'; readonly n: number }
  | { readonly key: 'ui.card.moveTo'; readonly cell: number }
  | { readonly key: 'ui.card.skip' }
  | { readonly key: 'ui.card.discount'; readonly bp: number }
  | { readonly key: 'ui.card.squareAuction'; readonly amount: number; readonly bp: number }
  | { readonly key: 'ui.card.globalInfraMult' | 'ui.card.globalPropMult'; readonly bp: number }
  | { readonly key: 'ui.card.globalUpgrade'; readonly bp: number }
  | { readonly key: 'ui.card.globalPay'; readonly bp: number; readonly amount: number }
  | { readonly key: 'ui.card.globalGet'; readonly amount: number };

/** Effect line of a non-choice card; null when the card has none (#2 draw again, #13 shows its die later). */
export function effectLine(effect: CardEffect, round: number): EffectLine | null {
  switch (effect.type) {
    case 'bankPays':
      return {
        key: 'ui.card.gain',
        amount: effect.scaleByRound ? scaledAmount(effect.amount, round, false) : effect.amount,
      };
    case 'payBank':
      return {
        key: 'ui.card.pay',
        amount: effect.scaleByRound ? scaledAmount(effect.amount, round, true) : effect.amount,
      };
    case 'shift':
      return { key: 'ui.card.shift', n: effect.steps };
    case 'moveTo':
      return { key: 'ui.card.moveTo', cell: effect.cell };
    case 'skipNextTurn':
      return { key: 'ui.card.skip' };
    case 'nextUpgradeDiscount':
      return { key: 'ui.card.discount', bp: effect.discountBp };
    case 'globalLasting': {
      const m = effect.mod;
      if (m.kind === 'infraRentMult') return { key: 'ui.card.globalInfraMult', bp: m.multBp };
      if (m.kind === 'propertyRentMult') return { key: 'ui.card.globalPropMult', bp: m.multBp };
      return { key: 'ui.card.globalUpgrade', bp: 10000 - m.multBp };
    }
    case 'globalInstant':
      return effect.op === 'eachPaysPctCash'
        ? { key: 'ui.card.globalPay', bp: effect.pctBp, amount: effect.cap }
        : { key: 'ui.card.globalGet', amount: effect.amount };
    default:
      return null;
  }
}

/** Values of a choice option label (`card.N.opt1|2`): the amount ×R and the cell where the option names one. */
export function optionValues(
  effect: CardEffect,
  round: number,
): { readonly amount?: number; readonly cell?: number } {
  switch (effect.type) {
    case 'bankPays':
      return {
        amount: effect.scaleByRound ? scaledAmount(effect.amount, round, false) : effect.amount,
      };
    case 'payBank':
      return {
        amount: effect.scaleByRound ? scaledAmount(effect.amount, round, true) : effect.amount,
      };
    case 'moveTo':
      return { cell: effect.cell };
    default:
      return {};
  }
}

/** Why an option is off (engine choiceDisabled, D238); null when there is no copy for the reason. */
export type DisabledReason = 'hasPass' | 'lastRound' | null;

export function disabledReason(effect: CardEffect, state: State): DisabledReason {
  if (effect.type === 'jailPass') return 'hasPass';
  if (
    (effect.type === 'auctionOwnWithBonus' || effect.type === 'skipNextTurn') &&
    state.lastRound
  ) {
    return 'lastRound';
  }
  return null;
}

/** Holdings «Торги на площі» can put up: own, not mortgaged, no levels in the group (engine torgyCells). */
export function squareCells(state: State, config: Config, seat: Seat): number[] {
  return state.cells
    .filter((x) => {
      if (x.owner !== seat || x.mortgage !== null) return false;
      const def = config.board[x.index];
      if (def?.kind === 'infra') return true;
      if (def?.kind !== 'property') return false;
      return !config.board.some(
        (d, i) =>
          d.kind === 'property' && d.group === def.group && (state.cells[i]?.level ?? 0) > 0,
      );
    })
    .map((x) => x.index);
}

/** The «Торги» cap of a holding: nominal × maxBidBp, rounded down (engine pushAuction). */
export function squareCap(config: Config, nominal: number, maxBidBp: number): number {
  return Math.floor((nominal * maxBidBp) / 10000);
}
