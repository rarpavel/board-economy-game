/**
 * Accessible name of a board cell for the «План» layer, screen readers and live
 * announcements: the single template from docs/product/texts-v1.md §7 (M5).
 *
 * `{index}. ` + non-empty `{name}`, `{kind}`, `{owner}`, `{level}`, `{rent}` joined
 * with ", " + `{here}`. Strings are injected so the same function serves UK and EN;
 * the final strings come from the i18n layer (owner: UX, key `ui.a11y.cell`).
 */

export type CellKind =
  'property' | 'infra' | 'start' | 'event' | 'tax' | 'jail' | 'fair' | 'goToJail';

export type CellOwnership =
  | { readonly status: 'unowned' }
  | { readonly status: 'owned'; readonly nick: string; readonly mortgaged: boolean };

export interface CellA11yInput {
  readonly index: number;
  /** Full cell name from the skin manifest (`cell.N`), nominative case. */
  readonly name: string;
  readonly kind: CellKind;
  /** Required for `property`. */
  readonly groupName?: string;
  /** Required for `start`: money for passing Start. */
  readonly startAmount?: number;
  /** Required for `goToJail`: skin term for the hold cell (`term.jail`). */
  readonly jailTerm?: string;
  /** Present for `property` and `infra`. */
  readonly ownership?: CellOwnership;
  /** Level ≥ 1 with its stage name; omitted at level 0. */
  readonly level?: { readonly n: number; readonly stageName: string };
  /** Current rent with every multiplier applied; read only when owned and not mortgaged. */
  readonly rent?: number;
  /** Who stands here, already localised ("ти" / "you" first). */
  readonly here: readonly string[];
}

export interface CellA11yStrings {
  readonly kind: {
    readonly property: (groupName: string) => string;
    readonly infra: string;
    readonly start: (amount: string) => string;
    readonly event: string;
    readonly tax: string;
    readonly jail: string;
    readonly fair: string;
    readonly goToJail: (jailTerm: string) => string;
  };
  readonly owned: (nick: string) => string;
  readonly unowned: string;
  readonly mortgaged: (nick: string) => string;
  readonly level: (n: number, stageName: string) => string;
  readonly rent: (amount: string) => string;
  /** Receives the joined list, e.g. "ти, Оля". */
  readonly here: (who: string) => string;
  readonly formatAmount: (amount: number) => string;
}

function kindText(input: CellA11yInput, s: CellA11yStrings): string {
  switch (input.kind) {
    case 'property':
      return s.kind.property(input.groupName ?? '');
    case 'infra':
      return s.kind.infra;
    case 'start':
      return s.kind.start(s.formatAmount(input.startAmount ?? 0));
    case 'event':
      return s.kind.event;
    case 'tax':
      return s.kind.tax;
    case 'jail':
      return s.kind.jail;
    case 'fair':
      return s.kind.fair;
    case 'goToJail':
      return s.kind.goToJail(input.jailTerm ?? '');
  }
}

function ownerText(ownership: CellOwnership | undefined, s: CellA11yStrings): string {
  if (ownership === undefined) return '';
  if (ownership.status === 'unowned') return s.unowned;
  return ownership.mortgaged ? s.mortgaged(ownership.nick) : s.owned(ownership.nick);
}

function rentText(input: CellA11yInput, s: CellA11yStrings): string {
  const o = input.ownership;
  if (input.rent === undefined || o === undefined || o.status !== 'owned' || o.mortgaged) return '';
  return s.rent(s.formatAmount(input.rent));
}

export function cellA11yLabel(input: CellA11yInput, s: CellA11yStrings): string {
  const parts = [
    input.name,
    kindText(input, s),
    ownerText(input.ownership, s),
    input.level !== undefined && input.level.n >= 1
      ? s.level(input.level.n, input.level.stageName)
      : '',
    rentText(input, s),
  ].filter((part) => part !== '');
  const here = input.here.length > 0 ? s.here(input.here.join(', ')) : '';
  return `${input.index}. ${parts.join(', ')}${here}`;
}

/** UK strings from texts-v1 §7. */
export const CELL_A11Y_UK: CellA11yStrings = {
  kind: {
    property: (groupName) => `група ${groupName}`,
    infra: 'інфраструктура',
    start: (amount) => `старт, +${amount} за прохід`,
    event: 'картка події',
    tax: 'платіж банку',
    jail: 'затримка',
    fair: 'рівень зі знижкою',
    goToJail: (jailTerm) => `відправка: ${jailTerm}`,
  },
  owned: (nick) => `власник ${nick}`,
  unowned: 'вільно',
  mortgaged: (nick) => `застава, власник ${nick}`,
  level: (n, stageName) => `рівень ${n}: ${stageName}`,
  rent: (amount) => `рента ${amount}`,
  here: (who) => `; тут: ${who}`,
  formatAmount: (amount) => String(amount),
};

/** EN strings from texts-v1 §7. */
export const CELL_A11Y_EN: CellA11yStrings = {
  kind: {
    property: (groupName) => `${groupName} set`,
    infra: 'infrastructure',
    start: (amount) => `start, +${amount} each pass`,
    event: 'event card',
    tax: 'pay the bank',
    jail: 'hold',
    fair: 'discounted level',
    goToJail: (jailTerm) => `sends you to: ${jailTerm}`,
  },
  owned: (nick) => `owned by ${nick}`,
  unowned: 'unowned',
  mortgaged: (nick) => `mortgaged, owned by ${nick}`,
  level: (n, stageName) => `level ${n}: ${stageName}`,
  rent: (amount) => `rent ${amount}`,
  here: (who) => `; here: ${who}`,
  formatAmount: (amount) => String(amount),
};
