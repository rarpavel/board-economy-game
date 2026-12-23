/**
 * Text and button of a ledger hint (#96, texts-v1 §3, §4.33): which catalogue key and which values, from the hint's
 * params and the match config. Pure, so each concept is unit-tested. L01, L02 and L09 live on their cards (D61).
 */
import { ON_CARD_CONCEPTS, type HintMessage } from '@rollisle/protocol';
import type { Config } from '../board/model.ts';
import { seatNumber, type SeatNamer } from './seatNames.ts';
import { formatAmount, type Locale, type MessageKey } from '../i18n/i18n.ts';
import type { HintAction } from './hintAction.ts';
import { bpPercent } from './roleText.ts';

export interface HintView {
  readonly key: MessageKey;
  readonly values: Record<string, string | number>;
  readonly button: {
    readonly key: MessageKey;
    readonly values: Record<string, string | number>;
    readonly action: HintAction;
  } | null;
}

/** Catalogue texts the view needs that are not numbers (role and skin names). */
export type Translate = (key: MessageKey) => string;

export function hintView(
  hint: HintMessage,
  config: Config,
  locale: Locale,
  t: Translate,
  /** Round-2 audit H7: the seat's nick; the seat number without it. */
  name: SeatNamer = seatNumber,
  /** Clarity audit r1 M7: the button names the cell it asks for. */
  cellName: (cell: number) => string = String,
): HintView | null {
  if (ON_CARD_CONCEPTS.includes(hint.concept)) return null;
  const money = (n: number): string => formatAmount(locale, n);
  const plain = (key: MessageKey, values: Record<string, string | number> = {}): HintView => ({
    key,
    values,
    button: null,
  });
  switch (hint.concept) {
    case 'L03':
      return plain(hint.params.side === 'payer' ? 'hint.L03.payer' : 'hint.L03.receiver');
    case 'L04': {
      const view = plain('hint.L04', { 'rules.groupRentMult': config.groupRentMultiplier });
      const b = hint.params.button;
      if (b === null) return view;
      const nick = name(b.target);
      return b.kind === 'cash'
        ? {
            ...view,
            button: {
              key: 'hint.L04.offer',
              values: { nick, amount: money(b.amount), cell: cellName(b.cell) },
              action: { kind: 'trade', target: b.target, cell: b.cell, cash: b.amount, give: null },
            },
          }
        : {
            ...view,
            button: {
              key: 'hint.L04.swap',
              values: { nick, cell: cellName(b.cell) },
              action: { kind: 'trade', target: b.target, cell: b.cell, cash: 0, give: b.give },
            },
          };
    }
    case 'L05':
      return plain('hint.L05');
    case 'L06':
    case 'L11': {
      const view =
        hint.concept === 'L06'
          ? plain('hint.L06', { 'rules.levelRentMult3': config.levelRentMultipliers[2] })
          : plain('hint.L11', {
              'rules.fairDiscount': bpPercent(locale, config.fairUpgradeDiscountBp),
            });
      const b = hint.params.button;
      return b === null
        ? view
        : {
            ...view,
            button: { key: 'hint.build', values: {}, action: { kind: 'build', cell: b.cell } },
          };
    }
    case 'L07':
      return plain('hint.L07', { n: hint.params.n });
    case 'L08':
      return {
        ...plain('hint.L08', { amount: money(hint.params.amount) }),
        button: {
          key: 'hint.L08.manage',
          values: {},
          action: { kind: 'property', cell: hint.params.cell },
        },
      };
    case 'L10':
      return plain('hint.L10', { 'rules.jailFine': money(config.jailFine) });
    case 'L12':
      return plain('hint.L12');
    case 'L13':
      return plain('hint.L13');
    case 'L14': {
      const p = hint.params;
      const role = t(`role.${p.role}.name` as MessageKey);
      switch (p.role) {
        case 'negotiator':
          return plain('hint.L14.negotiator', { 'role.name': role });
        case 'financier':
          return plain(p.redeem ? 'hint.L14.financier.redeem' : 'hint.L14.financier', {
            'role.name': role,
            amount: money(p.amount),
          });
        case 'traveler':
          return plain('hint.L14.traveler', {
            'role.name': role,
            'cell.0': t('term.start'),
            amount: money(p.amount),
          });
        default:
          return plain(`hint.L14.${p.role}`, { 'role.name': role, amount: money(p.amount) });
      }
    }
    case 'L15':
      return plain('hint.L15');
    case 'L16':
      return plain('hint.L16');
    default:
      return null;
  }
}
