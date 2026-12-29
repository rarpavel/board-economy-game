// @vitest-environment jsdom
/** Spec §25 З970: «Поради після партії»: nothing before the tap, then each kind in words, or why there is none. */
import type { Advice } from '@rollisle/bots/advice';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { SeatNamesProvider } from '../match/seatNames.ts';
import { loadReplay, parseReplay, type NoReplay, type Replay } from '../net/matchReplay.ts';
import { TOKENS } from '../app/endpoint.ts';
import { MatchAdvice } from './MatchAdvice.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const find = vi.hoisted(() => vi.fn());
vi.mock('@rollisle/bots/advice', () => ({ findAdvice: find }));

type Load = (matchId: string) => Promise<Replay | NoReplay>;
const replay = { seat: 0, config: {}, frames: [], own: [3, 8] } as unknown as Replay;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  find.mockReset().mockResolvedValue([]);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});
const at = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`);
const show = (load: Load): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <SeatNamesProvider value={(s) => `Бот ${s + 1}`}>
          <MatchAdvice
            matchId="m1"
            load={load}
            cellLabel={(c) => `К${c}`}
            groupLabel={(g) => `Г${g}`}
          />
        </SeatNamesProvider>
      </I18nProvider>,
    ),
  );
const tap = async (done: string): Promise<void> => {
  act(() => at('advice-open')?.click());
  await vi.waitFor(async () => {
    await act(() => new Promise((r) => setTimeout(r, 5)));
    expect(at(done)).not.toBeNull();
  });
};
const lines = (): string[] =>
  [...(at('advice-list')?.children ?? [])].map((li) => li.textContent?.replace(/\s/g, ' ') ?? '');

it('asks for nothing until the tap, then says each advice in one line', async () => {
  const advice: Advice[] = [
    {
      kind: 'lots',
      frame: 3,
      round: 2,
      lots: [
        { cell: 4, price: 67, nominal: 70 },
        { cell: 19, price: 95, nominal: 190 },
        { cell: 11, price: 60, nominal: 110 },
      ],
    },
    { kind: 'offer', frame: 9, round: 5, turns: 4, group: 'C', cell: 14, owner: 1, price: 218 },
    {
      kind: 'build',
      frame: 20,
      round: 9,
      turns: 7,
      group: 'A',
      cell: 1,
      cash: 1426,
      rent: 12,
      rentNext: 30,
    },
  ];
  find.mockResolvedValue(advice);
  const load = vi.fn<Load>().mockResolvedValue(replay);
  show(load);
  expect(load).not.toHaveBeenCalled();
  await tap('advice-list');
  expect(load).toHaveBeenCalledExactlyOnceWith('m1');
  expect(find.mock.calls[0]?.[0]).toMatchObject({ seat: 0, own: [3, 8] });
  expect(lines()).toEqual([
    'Раунд 2 Нижче за ціну до суперників переходять вільні клітинки: 3. Найбільша різниця: «К19» за 95 замість 190, «К11» за 60 замість 110. «Складний» бот купує їх або торгується на аукціоні: кожна приносить ренту й наближає до повної групи',
    'Раунд 5 До повної групи «ГC» бракує лише «К14», її має Бот 2, а пропозиції обміну від тебе немає 4 ходи поспіль. «Складний» бот пропонує 218 готівкою: повна група подвоює ренту й відкриває будівництво',
    'Раунд 9 Уся група «ГA» вже твоя, готівки 1 426, а нових рівнів немає 7 ходів поспіль. «Складний» бот будує одразу, спершу на «К1»: звичайна рента там зростає з 12 до 30',
  ]);
  expect(at('advice-open')).toBeNull();
  expect(document.activeElement?.id).toBe('advice-title');
});

it('says honestly that there is nothing to advise', async () => {
  show(() => Promise.resolve(replay));
  await tap('advice-none');
  expect(at('advice-none')?.textContent).toContain('немає порад');
});

it('without an answer says so and can be tried again', async () => {
  const load = vi.fn<Load>().mockResolvedValueOnce('failed').mockResolvedValueOnce(replay);
  show(load);
  await tap('advice-why');
  expect(at('advice-why')?.textContent).toContain('Поради не відкрилися');
  await tap('advice-none');
  expect(at('advice-why')).toBeNull();
});

it('a search that breaks is a failure, not an empty answer', async () => {
  find.mockRejectedValue(new Error('odd replay'));
  show(() => Promise.resolve(replay));
  await tap('advice-why');
  expect(at('advice-none')).toBeNull();
});

it.each([
  ['gone', '30 днів'],
  ['rules', 'правила гри оновилися'],
] as const)('%s: says why and offers no button', async (why, word) => {
  show(() => Promise.resolve(why));
  await tap('advice-why');
  expect(at('advice-why')?.textContent).toContain(word);
  expect(at('advice-open')).toBeNull();
});

it('a closed card stops the search', async () => {
  let pause: (() => Promise<void>) | undefined;
  find.mockImplementation((_input: unknown, p: () => Promise<void>) => {
    pause = p;
    return new Promise(() => undefined);
  });
  show(() => Promise.resolve(replay));
  act(() => at('advice-open')?.click());
  await vi.waitFor(() => expect(pause).toBeDefined());
  await expect(pause?.()).resolves.toBeUndefined();
  act(() => root.render(null));
  await expect(pause?.()).rejects.toThrow('closed');
});

it('reads the player’s own moves from the answer, and lives without them', async () => {
  vi.spyOn(TOKENS, 'get').mockResolvedValue('t1');
  const bad = { replay: { seat: 0, config: {}, frames: [], own: 'x' } };
  expect(parseReplay(bad)).toBe('failed');
  const fetchFn = vi.fn(() => Promise.resolve(new Response('{}')));
  expect(await loadReplay('m', fetchFn as unknown as typeof fetch)).toBe('failed');
});
