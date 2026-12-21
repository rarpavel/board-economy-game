/**
 * What the «План» layer reads (UX v2 §7.1, issue 106 decisions 1, 2): the cell names of the field by the one template
 * of texts-v1 §7, and a line per player. Pure, from the projected state, the rules config and the skin pack.
 */
import type { SkinManifest } from '@rollisle/skins';
import type { Config, State } from '../board/model.ts';
import { seatNumber, type SeatNamer } from '../match/seatNames.ts';
import { formatAmount, type Locale, type MessageKey, type Translate } from '../i18n/i18n.ts';
import { buyCardModel, skinCellName } from '../match/buyCard.ts';
import { cellName } from '../match/CardPanel.tsx';
import { capitalOf } from '../match/results.ts';
import { cellRent } from '../match/why.ts';
import { zapasText } from '../match/zapas.ts';
import { CELL_A11Y_EN, CELL_A11Y_UK, cellA11yLabel, type CellA11yInput } from './cellLabel.ts';

export interface PlanText {
  readonly t: Translate;
  readonly locale: Locale;
  readonly skin: SkinManifest | null;
  /** Round-2 audit H7: the seat's nick, as the rest of the match screen names it; the seat number without it. */
  readonly name?: SeatNamer;
}

/** The 32 cell names in move order: «12. Затишна кав'ярня, група C, власник 2, рівень 2: …, рента 64; тут: ти, 3». */
export function fieldLabels(
  state: State,
  config: Config,
  you: number | null,
  text: PlanText,
): string[] {
  const { locale } = text;
  const strings = {
    ...(locale === 'en' ? CELL_A11Y_EN : CELL_A11Y_UK),
    formatAmount: (n: number) => formatAmount(locale, n),
  };
  return cellInputs(state, config, you, text).map((input) => cellA11yLabel(input, strings));
}

/** What the one template of texts-v1 §7 says about each cell, before it is put into words. */
export function cellInputs(
  state: State,
  config: Config,
  you: number | null,
  { t, locale, skin, name: seatName = seatNumber }: PlanText,
): CellA11yInput[] {
  return state.cells.map((cell, index) => {
    const def = config.board[index];
    const model = buyCardModel(config, index, skin, locale);
    const here = state.seats
      .filter((s) => s.status === 'active' && s.position === index)
      .sort((a, b) => Number(b.seat === you) - Number(a.seat === you))
      .map((s) => (s.seat === you ? t('ui.plan.you') : seatName(s.seat)));
    const owned = def?.kind === 'property' || def?.kind === 'infra';
    const input: CellA11yInput = {
      index,
      name: skinCellName(skin, index, locale) ?? cellName(t, index),
      kind: def?.kind ?? 'event',
      here,
      ...(def?.kind === 'property' ? { groupName: model?.groupName ?? def.group } : {}),
      ...(def?.kind === 'start' ? { startAmount: config.passStartBonus } : {}),
      ...(def?.kind === 'goToJail' ? { jailTerm: t('term.jail') } : {}),
      ...(owned
        ? {
            ownership:
              cell.owner === null
                ? { status: 'unowned' as const }
                : {
                    status: 'owned' as const,
                    nick: cell.owner === you ? t('ui.plan.you') : seatName(cell.owner),
                    mortgaged: cell.mortgage !== null,
                  },
            rent: cellRent(state, config, index),
          }
        : {}),
      ...(cell.level >= 1
        ? {
            level: {
              n: cell.level,
              stageName: model?.stageNames?.[cell.level - 1] ?? String(cell.level),
            },
          }
        : {}),
    };
    return input;
  });
}

/** «2, Логіст, готівка 1 450, капітал 2 310, запас 4:10, ходить». */
export function playerLine(
  state: State,
  config: Config,
  seat: number,
  zapasMs: number | undefined,
  { t, locale, name: seatName = seatNumber }: PlanText,
): string {
  const s = state.seats.find((x) => x.seat === seat);
  if (s === undefined) return seatName(seat);
  const amount = (n: number): string => formatAmount(locale, n);
  const parts = [
    seatName(seat),
    s.role === null ? '' : t(`role.${s.role}.name` as MessageKey),
    t('ui.plan.cash', { amount: amount(s.cash) }),
    t('ui.plan.capital', { amount: amount(capitalOf(state, config, s.seat).total) }),
    zapasMs === undefined ? '' : t('ui.plan.zapas', { time: zapasText(zapasMs) }),
    s.status !== 'active' ? t('ui.plan.out') : state.turn?.seat === seat ? t('ui.plan.turn') : '',
  ];
  return parts.filter((p) => p !== '').join(', ');
}
