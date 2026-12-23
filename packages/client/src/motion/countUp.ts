/**
 * Capital count-up on the results screen (#88 acceptance, missing screen C15): the components count up in order
 * (cash, holdings, levels, the pass card) for every row at once, each over `COUNT_UP_MS`; «Без анімацій» shows the
 * table at once. One timeline on the motion clock, so the board ticker steps it.
 */
import { gsap } from 'gsap';
import { useEffect, useState } from 'react';
import { KEEP, sleepMotion } from './clock.ts';
import { COUNT_UP_MS, TIMING, type MotionMode } from './timing.ts';

/** `rows[r][c]`: component c of row r. */
export type Table = readonly (readonly number[])[];

/**
 * Starts counting `rows` up from zero; `onUpdate` gets the shown (integer) values on every frame. Returns a stop
 * function that shows the final values.
 */
export function countUp(
  rows: Table,
  mode: MotionMode,
  onUpdate: (shown: Table) => void,
): () => void {
  const columns = Math.max(0, ...rows.map((r) => r.length));
  const shown = rows.map((r) => r.map(() => 0));
  const emit = (): void => onUpdate(shown.map((r) => r.map((v) => Math.round(v))));
  const final = (): void => onUpdate(rows);
  if (mode === 'none' || mode === 'reduced' || columns === 0) {
    final();
    return () => undefined;
  }
  // «Швидкі»: counters shrink with the pause factor k (motion-engine-requirements item 7).
  const step = (COUNT_UP_MS * TIMING[mode].k) / 1000;
  const tl = gsap.timeline({ data: KEEP, onUpdate: emit, onComplete: final });
  for (let c = 0; c < columns; c++) {
    rows.forEach((row, r) => {
      const values = shown[r] as number[];
      tl.to(values, { [c]: row[c] ?? 0, duration: step, ease: 'power3.out' }, c * step);
    });
  }
  emit();
  sleepMotion();
  return () => {
    tl.progress(1);
    tl.kill();
  };
}

/**
 * React side: the shown values of `rows`, counting up once per new table. `wake` starts the frame source that steps
 * the motion clock (the board ticker of the match screen) and says whether there is one.
 */
export function useCountUp(rows: Table, mode: MotionMode, wake: () => boolean): Table {
  const key = JSON.stringify(rows);
  const [shown, setShown] = useState<Table>(() =>
    mode === 'none' || mode === 'reduced' ? rows : rows.map((r) => r.map(() => 0)),
  );
  useEffect(() => {
    const table = JSON.parse(key) as Table;
    const stop = countUp(table, mode, setShown);
    // No frame source (the board failed to start): show the table rather than zeros.
    if (!wake()) stop();
    return stop;
    // `key` stands for `rows`; a new `wake` is not a reason to count again.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [key, mode]);
  return shown;
}

/**
 * Redesign G1: one number counting from `from` to `to` over `ms` (power3.out, on the motion clock), as the HUD's cash
 * does; `onUpdate` gets the shown integer on every frame and `to` at the end. Returns a stop function that shows `to`.
 */
export function countTo(
  from: number,
  to: number,
  ms: number,
  onUpdate: (shown: number) => void,
): () => void {
  const value = { v: from };
  const tween = gsap.to(value, {
    v: to,
    duration: ms / 1000,
    ease: 'power3.out',
    data: KEEP,
    onUpdate: () => onUpdate(Math.round(value.v)),
    onComplete: () => onUpdate(to),
  });
  sleepMotion();
  return () => {
    tween.progress(1);
    tween.kill();
  };
}
