// @vitest-environment jsdom
/** Spec §25 З790: «Переглянути партію» on a past match, or why it cannot be watched. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parseReplay } from '../net/matchReplay.ts';
import { parsePastMatch, type PastMatch } from '../net/pastMatch.ts';
import { WatchMatch, type LoadReplay } from './WatchMatch.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../replay/ReplayScreen.tsx', () => ({ ReplayScreen: () => <p data-testid="replay" /> }));

const body = (replay?: string) => ({
  match: {
    skin: 'skin.island',
    seats: [{ seat: 0, place: 1, who: 'you', nick: null }],
    story: null,
    replay,
  },
});
const past = (replay?: string): PastMatch => parsePastMatch(body(replay)) as PastMatch;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => act(() => root.unmount()));
const at = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`);
const show = (match: PastMatch, load?: LoadReplay): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <WatchMatch matchId="a" match={match} load={load} />
      </I18nProvider>,
    ),
  );
const tap = async (): Promise<void> => {
  act(() => at('watch-match')?.click());
  await act(() => new Promise((r) => setTimeout(r, 20)));
};

it.each([
  ['gone', '30 днів'],
  ['rules', 'правил'],
])('%s: says why and offers no button', (why, word) => {
  show(past(why));
  expect(at('watch-match')).toBeNull();
  expect(at('watch-match-why')?.textContent).toContain(word);
});

it('an older server says nothing of a replay: neither does the sheet', () => {
  show(past());
  expect(host.textContent).toBe('');
});

it('opens on the tap; without an answer says so and can be tried again', async () => {
  const load = vi
    .fn<LoadReplay>()
    .mockResolvedValueOnce('failed')
    .mockResolvedValueOnce({ seat: 0 } as never);
  show(past('ready'), load);
  await tap();
  expect(at('watch-match-why')?.textContent).toContain('Перегляд не відкрився');
  await tap();
  expect(load).toHaveBeenCalledTimes(2);
  expect(at('watch-match-why')).toBeNull();
  expect(at('replay')).not.toBeNull();
});

it('a replay this client cannot read does not open', () => {
  expect(parseReplay({ unavailable: 'gone' })).toBe('gone');
  for (const bad of [null, {}, { replay: {} }, { replay: { seat: 0, config: {}, frames: [{}] } }])
    expect(parseReplay(bad)).toBe('failed');
});
