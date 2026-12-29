/** Spec §25 З790: where in the replay each turning point of «Як складалася партія» (match/story.ts) is. */
import type { Config } from '../board/model.ts';
import type { Moment } from '../match/story.ts';
import type { Replay, ReplayFrame } from '../net/matchReplay.ts';

const has = (
  f: ReplayFrame,
  type: string,
  fits: (p: Record<string, unknown>) => boolean,
): boolean => f.batches.some((b) => b.events.some((e) => e.type === type && fits(e.payload ?? {})));

function ownsGroup(f: ReplayFrame, config: Config, group: string, seat: number): boolean {
  return config.board.every(
    (d, i) => d.kind !== 'property' || d.group !== group || f.state.cells[i]?.owner === seat,
  );
}

/** The frame that shows `m` as it plays; the last one of its round when no single turn made it (the lead). */
export function momentFrame({ frames, config, seat: you }: Replay, m: Moment): number {
  const inRound = frames.flatMap((f, i) => (f.state.round === m.round && i > 0 ? [i] : []));
  const made = inRound.find((i) => {
    const f = frames[i];
    const before = frames[i - 1];
    if (f === undefined || before === undefined) return false;
    switch (m.kind) {
      case 'group':
        return ownsGroup(f, config, m.group, m.seat) && !ownsGroup(before, config, m.group, m.seat);
      case 'paid':
      case 'got': {
        const [from, to] = m.kind === 'paid' ? [you, m.seat] : [m.seat, you];
        return has(
          f,
          'MONEY',
          (p) =>
            p['cause'] === 'rent' &&
            p['from'] === from &&
            p['to'] === to &&
            p['amount'] === m.amount,
        );
      }
      case 'bankrupt':
        return has(f, 'BANKRUPT', (p) => p['seat'] === you);
      case 'surrender':
        return has(f, 'SURRENDERED', (p) => p['seat'] === you);
      default:
        return false;
    }
  });
  return made ?? inRound.at(-1) ?? frames.length - 1;
}
