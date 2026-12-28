// @vitest-environment jsdom
/** З590, D850: what the results put on the picture and in the text, and that no nick is among it. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { drawPicture, type PictureFacts } from './resultPicture.ts';
import { Results } from './Results.tsx';
import { SeatNamesProvider } from './seatNames.ts';
import { ShareResult } from './ShareResult.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const say = vi.fn<(line: string) => void>();
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => undefined;
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  say.mockReset();
  Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  vi.restoreAllMocks();
});
const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};
const byId = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

async function tap(draw: (facts: PictureFacts) => Promise<Blob>): Promise<void> {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ShareResult
          seat={1}
          place={2}
          players={4}
          capital={2310}
          clockMs={2_400_000}
          skin="skin.island"
          look={undefined}
          say={say}
          draw={draw}
        />
      </I18nProvider>,
    ),
  );
  await act(async () => byId('results-share')?.click());
  await flush();
}

it('the picture has the place, the field, three numbers and the address', async () => {
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  const draw = vi.fn<(facts: PictureFacts) => Promise<Blob>>(async () => new Blob(['x']));
  await tap(draw);
  expect(draw.mock.calls[0]?.[0]).toEqual({
    skin: 'skin.island',
    player: 2,
    won: false,
    heading: '2-ге місце',
    field: 'Поле «Острів Rollisle»',
    tiles: [
      { label: 'Капітал', value: expect.stringMatching(/^2\s?310$/) as string },
      { label: 'Гравців', value: '4' },
      { label: 'Час партії', value: '40:00' },
    ],
    address: location.host,
  });
  expect(say).toHaveBeenCalledWith('Картинка готова: надішли її друзям');
});

it('a picture that failed says so and is drawn again on the next tap', async () => {
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  const draw = vi
    .fn<(facts: PictureFacts) => Promise<Blob>>(async () => new Blob(['x']))
    .mockRejectedValueOnce(new Error('no art'));
  await tap(draw);
  expect(say).toHaveBeenLastCalledWith('Картинка не вийшла. Спробуй ще раз');
  await act(async () => byId('results-share')?.click());
  await flush();
  expect(draw).toHaveBeenCalledTimes(2);
  expect(say).toHaveBeenLastCalledWith('Картинка готова: надішли її друзям');
});

it('the Android app: the picture on the screen and the link through the menu', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android 15; wv) RollisleApp/1.1');
  const share = vi.fn<(d: ShareData) => Promise<void>>(async () => undefined);
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  await tap(async () => new Blob(['x']));
  expect(byId('results-share-picture')?.getAttribute('alt')).toContain('2-ге місце');
  expect(say).not.toHaveBeenCalled();
  await act(async () => byId('results-share-link')?.click());
  expect(share).toHaveBeenCalledWith({
    text: `Моя партія в Rollisle: 2-ге місце. Спробуй і ти: ${location.origin}`,
  });
});

it('every word drawn comes from the facts', () => {
  const words: string[] = [];
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get: (_, name) =>
      name === 'fillText'
        ? (s: string) => words.push(s)
        : name === 'measureText'
          ? () => ({ width: 1 })
          : () => ({ addColorStop: () => undefined }),
    set: () => true,
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const art = document.createElement('canvas');
  drawPicture(
    ctx,
    {
      skin: 'skin.ua',
      player: 1,
      look: undefined,
      won: true,
      heading: 'H',
      field: 'F',
      tiles: [{ label: 'L', value: 'V' }],
      address: 'A',
    },
    { island: art, sheet: art },
  );
  expect(words.sort()).toEqual(['A', 'F', 'H', 'L', 'Rollisle', 'V']);
});

const config = {
  board: [{ kind: 'start' }],
  groups: {},
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  jailFine: 50,
  redeemFeeBp: 1000,
  upgradeSaleBp: 5000,
  groupRentMultiplier: 2,
} as unknown as Config;
const state = {
  status: 'finished',
  seats: [0, 1].map((seat) => ({ seat, cash: 100, jailPasses: 0, role: null, status: 'active' })),
  cells: [{ index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null }],
  result: { ranking: [1, 0] },
} as unknown as State;

it.each([
  ['a player has the button, outside the row of «Реванш»', 0, true],
  ['a spectator has none', null, false],
] as const)('%s', (_name, you, there) => {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <SeatNamesProvider value={(s) => `Нік${s}`}>
          <Results
            state={state}
            config={config}
            you={you}
            onLeave={() => {}}
            mode="none"
            share={{ skin: 'skin.ua', look: undefined, say }}
          />
        </SeatNamesProvider>
      </I18nProvider>,
    ),
  );
  expect(byId('results-share') !== null).toBe(there);
  expect(document.querySelector('.results-actions [data-testid="results-share"]')).toBeNull();
});
