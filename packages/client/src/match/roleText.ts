/** Numbers of a role description (texts-v1 §4.10, §6.1): taken from the match config, never written into copy. */
import type { Config } from '../board/model.ts';
import type { Locale, MessageValues, Translate } from '../i18n/i18n.ts';

export type RoleId = keyof Config['roles'];

/** Basis points as a locale percent: 1500 → «15%». */
export function bpPercent(locale: Locale, bp: number): string {
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(
    bp / 10_000,
  );
}

export function roleValues(
  config: Config,
  role: RoleId,
  locale: Locale,
  t: Translate,
): MessageValues {
  const def = config.roles[role];
  switch (def.id) {
    case 'builder':
      return { 'rules.builderDiscount': bpPercent(locale, def.upgradeDiscountBp) };
    case 'negotiator':
      return {
        'rules.negotiatorTradesPerPair': def.maxTradesPerPair,
        'rules.negotiatorOfferSec': def.offerTtlSec,
      };
    case 'auctioneer':
      return { 'rules.auctioneerDiscount': bpPercent(locale, def.auctionPayDiscountBp) };
    case 'logist':
      return { 'rules.logistInfraBonus': bpPercent(locale, def.infraRentBonusBp) };
    case 'financier':
      return { 'rules.financierMortgagePct': bpPercent(locale, def.mortgageBp) };
    case 'traveler':
      return { 'cell.0': t('term.start'), amount: def.passStartExtra };
  }
}
