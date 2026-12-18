/**
 * «Твоя ситуація» (texts-v1 §4.6, §4.46; D19, D65): what a friend who took a bot's seat mid-match needs first, from
 * the public state only. Pure, so the numbers are unit-tested.
 */
import type { Config, State } from '../board/model.ts';
import { groupCells } from './manage.ts';
import { capitalOf } from './results.ts';

type Seat = State['seats'][number]['seat'];
type GroupId = keyof Config['groups'];

export interface Situation {
  readonly seat: Seat;
  readonly role: State['seats'][number]['role'];
  readonly cash: number;
  /** Group cells owned (spec: «об'єкт» = group cell). */
  readonly objects: number;
  /** The group with the most own cells, when at least 2 of it (texts §4.6: else «Повних груп поки немає»). */
  readonly group: { readonly id: GroupId; readonly cell: number; readonly k: number } | null;
  readonly round: number;
  /** Place by capital among the seats still in the game, and how many they are. */
  readonly place: number;
  readonly players: number;
}

export function situationOf(state: State, config: Config, seat: Seat): Situation | null {
  const me = state.seats.find((s) => s.seat === seat);
  if (me === undefined) return null;
  let objects = 0;
  let group: Situation['group'] = null;
  for (const id of Object.keys(config.groups) as GroupId[]) {
    const cells = groupCells(config, id);
    const k = cells.filter((c) => state.cells[c]?.owner === seat).length;
    objects += k;
    const first = cells[0];
    if (k >= 2 && first !== undefined && (group === null || k > group.k))
      group = { id, cell: first, k };
  }
  const active = state.seats
    .filter((s) => s.status === 'active')
    .map((s) => ({ seat: s.seat, total: capitalOf(state, config, s.seat).total }))
    .sort((a, b) => b.total - a.total || a.seat - b.seat);
  const at = active.findIndex((x) => x.seat === seat);
  return {
    seat,
    role: me.role,
    cash: me.cash,
    objects,
    group,
    round: state.round,
    place: at < 0 ? active.length : at + 1,
    players: active.length,
  };
}
