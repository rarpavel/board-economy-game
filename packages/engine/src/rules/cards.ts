/**
 * Personal event cards: draw, reshuffle, effects, choices (engine-draft v9 §4.7; spec v9 §8; event-deck v7;
 * D52, D109, D141, D197, D230, D238, D258).
 */
import type { Action } from '../types/actions.ts';
import type { CardEffect, CardId, CellIndex, SeatId } from '../types/config.ts';
import { pushAuction } from './auction.ts';
import {
  ceilF,
  cardById,
  cell,
  charge,
  floorF,
  frac,
  groupHasLevels,
  groupOf,
  mul,
  need,
  owned,
  roundFactor,
  seat,
  type Ctx,
  bankPays,
  emit,
} from './core.ts';
import { applyGlobal } from './globals.ts';
import { needSeat } from './seat-guards.ts';
import { move, stepsTo } from './turn.ts';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;

/**
 * Takes the top card. An empty draw pile is refilled from the discard in the order of the action's
 * spare.deckOrder (D230). A global already triggered this round is skipped to the discard (D110, D145).
 */
export function drawCard(ctx: Ctx): CardId {
  const { s } = ctx;
  const d = s.deck;
  for (;;) {
    if (d.drawPile.length === 0) {
      // Reshuffling needs the room's order; an action without spare cannot draw from an empty pile.
      need(ctx.spare !== null, 'WRONG_PHASE');
      const order = ctx.spare.deckOrder.filter((c) => d.discard.includes(c));
      need(order.length === d.discard.length && order.length > 0, 'WRONG_PHASE');
      d.drawPile = order;
      d.discard = [];
    }
    const c = d.drawPile.shift() as CardId;
    if (cardById(s, c).scope === 'global' && (s.globalsThisRound as string[]).includes(c)) {
      d.discard.push(c);
      continue;
    }
    return c;
  }
}

/** Cells «Торги на площі» can sell: own, not mortgaged, no upgrades in the group. */
export function torgyCells(ctx: Ctx, i: SeatId): CellIndex[] {
  const { s } = ctx;
  return owned(s, i).filter((c) => {
    if (cell(s, c).mortgage !== null) return false;
    const g = groupOf(s, c);
    return g === null || !groupHasLevels(s, g);
  });
}

/** Options that cannot be taken (D238): «Торги» in the last round or without a cell, a second pass, #5 skip in the last round. */
export function choiceDisabled(ctx: Ctx, i: SeatId, options: readonly CardEffect[]): (0 | 1)[] {
  const { s } = ctx;
  const out: (0 | 1)[] = [];
  options.forEach((o, k) => {
    const off =
      (o.type === 'auctionOwnWithBonus' && (s.lastRound || torgyCells(ctx, i).length === 0)) ||
      (o.type === 'jailPass' && seat(s, i).jailPasses === 1) ||
      (o.type === 'skipNextTurn' && s.lastRound);
    if (off) out.push(k as 0 | 1);
  });
  return out;
}

function scaled(ctx: Ctx, amount: number): { up: number; down: number } {
  const m = mul(frac(amount), roundFactor(ctx.s));
  return { up: ceilF(m), down: floorF(m) };
}

/** Applies a card that was just drawn by `i`. */
export function playCard(ctx: Ctx, i: SeatId, c: CardId): void {
  const { s } = ctx;
  const def = cardById(s, c);
  const e = def.effect;
  emit(s, { type: 'CARD_DRAWN', payload: { seat: i, card: c } });
  if (e.type === 'choice') {
    const disabled = choiceDisabled(ctx, i, e.options);
    const only = disabled[0];
    // D238: a card with a single possible option applies it at once.
    if (only !== undefined) {
      applyOption(ctx, i, c, e.options, (1 - only) as 0 | 1, null);
      return;
    }
    // D258: disabled options are fixed when the card is drawn.
    s.cardChoice = { seat: i, cardId: c, disabled };
    return;
  }
  if (e.type === 'jailPass' || e.type === 'drawAnother') {
    throw new Error(`card ${c}: ${e.type} exists only as an option`);
  }
  s.deck.discard.push(c);
  emit(s, { type: 'CARD_RESOLVED', payload: { seat: i, card: c, option: null } });
  applyEffect(ctx, i, c, e, false);
}

function applyEffect(
  ctx: Ctx,
  i: SeatId,
  c: CardId,
  e: Exclude<CardEffect, { type: 'choice' | 'jailPass' | 'drawAnother' }>,
  fromChoice: boolean,
  torgyCell: CellIndex | null = null,
): void {
  const { s } = ctx;
  const p = seat(s, i);
  switch (e.type) {
    case 'bankPays':
      bankPays(s, i, e.scaleByRound ? scaled(ctx, e.amount).down : e.amount, 'card');
      return;
    case 'payBank':
      charge(s, i, null, e.scaleByRound ? scaled(ctx, e.amount).up : e.amount, 'card', {
        kind: 'postRoll',
      });
      return;
    case 'nextUpgradeDiscount':
      p.upgradeDiscountToken = 1;
      return;
    case 'shift':
      move(ctx, i, e.steps);
      return;
    case 'moveTo':
      move(ctx, i, stepsTo(p.position, e.cell));
      return;
    case 'skipNextTurn':
      // #12 has no effect in the last round (D238); the #5 option chosen is always kept (D258).
      if (fromChoice || !s.lastRound) p.skipTurns += 1;
      return;
    case 'extraDie': {
      const die = ctx.spare?.dice[ctx.spareDie];
      need(die !== undefined, 'WRONG_PHASE');
      ctx.spareDie += 1;
      move(ctx, i, die);
      return;
    }
    case 'auctionOwnWithBonus':
      if (torgyCell === null) throw new Error('invariant: «Торги» without a cell');
      pushAuction(s, torgyCell, 'cardTrade', { seller: i });
      return;
    case 'nothing':
      return;
    case 'globalInstant':
    case 'globalLasting':
      applyGlobal(s, c, i);
      return;
  }
}

function applyOption(
  ctx: Ctx,
  i: SeatId,
  c: CardId,
  options: readonly [CardEffect, CardEffect],
  k: 0 | 1,
  torgyCell: CellIndex | null,
): void {
  const { s } = ctx;
  const o = options[k];
  emit(s, { type: 'CARD_RESOLVED', payload: { seat: i, card: c, option: k } });
  if (o.type === 'jailPass') {
    seat(s, i).jailPasses = 1;
    return;
  }
  if (o.type === 'drawAnother') {
    // D141: the next card is drawn first, then #2 goes to the discard.
    const next = drawCard(ctx);
    s.deck.discard.push(c);
    playCard(ctx, i, next);
    return;
  }
  if (o.type === 'choice') throw new Error(`card ${c}: nested choice`);
  s.deck.discard.push(c);
  applyEffect(ctx, i, c, o, true, torgyCell);
}

export function cardChoose(ctx: Ctx, a: Of<'CARD_CHOOSE'>): void {
  choose(ctx, a.by, a.option, a.cell);
}

function choose(ctx: Ctx, by: SeatId, opt: number, chosenCell: CellIndex | undefined): void {
  const { s } = ctx;
  const i = needSeat(s, by);
  const cc = s.cardChoice;
  need(cc !== null && cc.seat === i && s.interrupts.length === 0, 'WRONG_PHASE');
  need(opt === 0 || opt === 1, 'CHOICE_DISABLED');
  need(!cc.disabled.includes(opt), 'CHOICE_DISABLED');
  const e = cardById(s, cc.cardId).effect;
  if (e.type !== 'choice') throw new Error('invariant: card choice on a plain card');
  let torgyCell: CellIndex | null = null;
  if (e.options[opt].type === 'auctionOwnWithBonus') {
    need(chosenCell !== undefined && torgyCells(ctx, i).includes(chosenCell), 'NOT_OWNER');
    torgyCell = chosenCell;
  }
  s.cardChoice = null;
  const t = s.turn;
  if (t !== null) t.phase = 'postRoll';
  applyOption(ctx, i, cc.cardId, e.options, opt, torgyCell);
}

/** Card choice timeout (D113): the card's timeout option, or the other one if it is disabled. */
export function timeoutCard(ctx: Ctx): void {
  const { s } = ctx;
  const cc = s.cardChoice;
  need(cc !== null && s.interrupts.length === 0, 'WRONG_PHASE');
  const e = cardById(s, cc.cardId).effect;
  if (e.type !== 'choice') throw new Error('invariant: card choice on a plain card');
  const pick = cc.disabled.includes(e.timeoutPick) ? ((1 - e.timeoutPick) as 0 | 1) : e.timeoutPick;
  choose(ctx, cc.seat, pick, undefined);
}
