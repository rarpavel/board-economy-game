import type { CellKind } from '../../src/plan/cellLabel.ts';

/** Spike-only copy of the Ukrainian skin board (texts-v1 §5.2, §5.3). The real data comes from packages/skins. */
export interface DemoCell {
  readonly name: string;
  readonly kind: CellKind;
  readonly group?: string;
}

const G = {
  A: 'Поділля',
  B: 'Галичина',
  C: 'Полісся',
  D: 'Слобожанщина',
  E: 'Причорномор\u2019я',
  F: 'Наддніпрянщина',
} as const;

const p = (name: string, group: string): DemoCell => ({ name, kind: 'property', group });
const RUMOURS: DemoCell = { name: 'Чутки з базару', kind: 'event' };

export const JAIL_TERM = 'Карантин документів';
export const START_AMOUNT = 240;

export const CELLS: readonly DemoCell[] = [
  { name: 'Роздоріжжя', kind: 'start' },
  p('Яблуневий хутір', G.A),
  RUMOURS,
  p('Цукрова лавка', G.A),
  p('Фонтанна набережна', G.A),
  { name: 'Залізниця', kind: 'infra' },
  { name: 'Комуналка', kind: 'tax' },
  RUMOURS,
  { name: JAIL_TERM, kind: 'jail' },
  p('Кав\u2019ярня «Під брамою»', G.B),
  p('Шоколадна кам\u2019яниця', G.B),
  p('Карпатська сироварня', G.B),
  { name: 'Морський порт', kind: 'infra' },
  p('Медоварня «Бортник»', G.C),
  p('Поліський льон', G.C),
  p('Дубова артіль', G.C),
  { name: 'Ярмарок', kind: 'fair' },
  p('Слобідська друкарня', G.D),
  RUMOURS,
  p('Сталевий плуг', G.D),
  p('Код-слобода', G.D),
  { name: 'Енергомережа', kind: 'infra' },
  { name: 'Плата за вивіску', kind: 'tax' },
  RUMOURS,
  { name: 'Виклик до податкової', kind: 'goToJail' },
  p('Рибальня «Шаланда»', G.E),
  p('Винарня «Лиман»', G.E),
  p('Яхт-клуб «Маяк»', G.E),
  { name: 'Зв\u2019язок', kind: 'infra' },
  p('Біолаб на Подолі', G.F),
  p('Фінтех «Каштан»', G.F),
  p('Вежа над Дніпром', G.F),
];

/** Illustrative ownership so every template part is exercised (texts-v1 §7 examples). */
export const OWNERS: ReadonlyMap<
  number,
  { nick: string; mortgaged: boolean; level?: number; rent: number }
> = new Map([
  [12, { nick: 'Гліб', mortgaged: false, rent: 60 }],
  [14, { nick: 'Оля', mortgaged: false, level: 2, rent: 144 }],
  [9, { nick: 'Оля', mortgaged: true, rent: 20 }],
  [3, { nick: 'Гліб', mortgaged: false, level: 1, rent: 30 }],
]);

export const STAGES = ['', 'Оновлення', 'Розквіт', 'Перлина острова'] as const;

/** Scripted dice: the client never rolls (dice arrive from the server, AGENTS.md). */
export const SCRIPTED_ROLLS: readonly (readonly [number, number])[] = [
  [4, 3],
  [2, 5],
  [6, 6],
  [1, 3],
  [5, 2],
  [3, 3],
  [2, 1],
  [6, 4],
];
