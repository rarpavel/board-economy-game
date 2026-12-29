// @vitest-environment jsdom
/** Spec §25 З751: a past match keeps the colours it was played in; one without them goes by seat, as before. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parsePastMatch } from '../net/pastMatch.ts';
import { PastMatchView } from './PastMatchView.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const line = (seat: number, place: number) => ({
  seat,
  place,
  exit: 'finished',
  capital: [1500, 1600, 900, 1100],
  rentGot: null,
  rentPaid: null,
  group: null,
  outRound: null,
});
const match = {
  skin: 'skin.island',
  seats: [
    { seat: 0, place: 1, who: 'you', nick: null },
    { seat: 1, place: 2, who: 'player', nick: 'Марко' },
    { seat: 2, place: 3, who: 'bot', nick: null },
  ],
  story: { seats: [line(0, 1), line(1, 2), line(2, 3)] },
};

/** The colours of the story's legend, by place (= by seat here). */
async function colours(slots?: unknown): Promise<(string | undefined)[]> {
  const past = parsePastMatch({ match: { ...match, slots } });
  if (past === null) throw new Error('not parsed');
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <I18nProvider locale="uk">
        <PastMatchView matchId="a" match={past} loadPack={() => Promise.resolve(null)} />
      </I18nProvider>,
    ),
  );
  const marks = [...host.querySelectorAll<HTMLElement>('.story-legend .story-mark')];
  const out = marks.map((m) => m.style.getPropertyValue('--pc'));
  act(() => root.unmount());
  return out;
}

it('people have the room’s colours, the bot takes the one left', async () => {
  const slots = [
    { seat: 0, slot: 2 },
    { seat: 1, slot: 0 },
  ];
  expect(await colours(slots)).toEqual(['var(--player-3)', 'var(--player-1)', 'var(--player-2)']);
});

it('an older match, an older server and a malformed list leave the colours by seat', async () => {
  const bySeat = ['var(--player-1)', 'var(--player-2)', 'var(--player-3)'];
  for (const slots of [undefined, [], null, [null, { seat: 0, slot: 9 }, { seat: '0', slot: 1 }]])
    expect(await colours(slots)).toEqual(bySeat);
});
