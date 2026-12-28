/** Spec §25 З640: the turning points and the chart's geometry of «Як складалася партія», from the server's story. */
import type { Story, StoryGroupId, StorySeat } from '../net/story.ts';

export type Moment =
  | { readonly kind: 'lead'; readonly round: number; readonly seat: number }
  | {
      readonly kind: 'group';
      readonly round: number;
      readonly seat: number;
      readonly group: StoryGroupId;
      readonly amount: number;
    }
  | {
      readonly kind: 'paid' | 'got';
      readonly round: number;
      readonly seat: number;
      readonly cell: number;
      readonly amount: number;
    }
  | { readonly kind: 'bankrupt' | 'surrender'; readonly round: number };

export const MAX_MOMENTS = 3;

/**
 * The round from whose end `seat` stays strictly richest of those still in to the match's end; null when it does not end
 * richest. A seat that surrendered keeps its money, but is no longer a rival.
 */
export function leadRound(story: Story, seat: number): number | null {
  const mine = story.seats.find((s) => s.seat === seat)?.capital ?? [];
  const ahead = (r: number): boolean =>
    story.seats.every(
      (s) =>
        s.seat === seat ||
        (s.outRound !== null && r >= s.outRound) ||
        (s.capital[r] ?? 0) < (mine[r] ?? 0),
    );
  let from: number | null = null;
  for (let r = mine.length - 1; r >= 1 && ahead(r); r--) from = r;
  return from;
}

/**
 * Up to three moments that explain the result to `you`, in the order they happened. The winner sees what won the match
 * (the own group, the lead, the largest rent received); anyone else what lost it (going out, the largest rent paid,
 * the winner's group, the lead).
 */
export function storyMoments(story: Story, you: number): Moment[] {
  const me = story.seats.find((s) => s.seat === you);
  const winner = story.seats.find((s) => s.place === 1);
  if (me === undefined || winner === undefined) return [];
  const group = ({ seat, group: g }: StorySeat): Moment[] =>
    g === null ? [] : [{ kind: 'group', round: g.round, seat, group: g.group, amount: g.rent }];
  const round = leadRound(story, winner.seat);
  const lead: Moment[] = round === null ? [] : [{ kind: 'lead', round, seat: winner.seat }];
  let picked: Moment[];
  if (me === winner) {
    const got = me.rentGot;
    picked = [
      ...group(me),
      ...lead,
      ...(got === null
        ? []
        : [
            {
              kind: 'got' as const,
              round: got.round,
              seat: got.other,
              cell: got.cell,
              amount: got.amount,
            },
          ]),
    ];
  } else {
    const paid = me.rentPaid;
    const out: Moment[] =
      // «Вийти» has a substitute play on: what happened to the seat then is not the player's.
      me.outRound === null || me.exit === 'leave'
        ? []
        : [
            {
              kind: me.exit === 'surrender' ? ('surrender' as const) : ('bankrupt' as const),
              round: me.outRound,
            },
          ];
    picked = [
      ...out,
      ...(paid === null
        ? []
        : [
            {
              kind: 'paid' as const,
              round: paid.round,
              seat: paid.other,
              cell: paid.cell,
              amount: paid.amount,
            },
          ]),
      ...group(winner),
      ...lead,
    ];
  }
  return picked.slice(0, MAX_MOMENTS).sort((a, b) => a.round - b.round);
}

/** The top of the scale: 1, 2, 2.5 or 5 × 10^k, not below the largest capital. */
export function scaleTop(max: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, max)));
  return ([1, 2, 2.5, 5].find((k) => k * p >= max) ?? 10) * p;
}

/** Where a seat's line ends: the round it went out, else the match's end. */
export const lastRoundOf = (s: StorySeat): number =>
  Math.min(s.outRound ?? s.capital.length - 1, s.capital.length - 1);

/** Moves marks apart so neighbours stand at least `gap` from each other inside 0–100; keeps their order. */
export function spread(ys: readonly number[], gap: number): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => (ys[a] ?? 0) - (ys[b] ?? 0));
  const out = [...ys];
  let floor = 0;
  for (const i of order) {
    out[i] = Math.max(out[i] ?? 0, floor);
    floor = (out[i] ?? 0) + gap;
  }
  let ceil = 100;
  for (const i of [...order].reverse()) {
    out[i] = Math.min(out[i] ?? 0, ceil);
    ceil = (out[i] ?? 0) - gap;
  }
  return out;
}
