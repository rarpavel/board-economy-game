// @vitest-environment jsdom
/** З632, D892: the pawn on the result picture has the colour the player had in the room and on the board. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { PictureFacts } from './resultPicture.ts';
import { SeatColoursProvider, seatColours } from './seatColours.ts';
import { ShareResult } from './ShareResult.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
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
});

it('takes the colour from the room, not from the turn order', async () => {
  const drawn: PictureFacts[] = [];
  // The host (room slot 0) moves third: seat 2.
  const colourOf = seatColours(4, [
    { seat: 2, slot: 0 },
    { seat: 0, slot: 1 },
  ] as Parameters<typeof seatColours>[1]);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <SeatColoursProvider value={colourOf}>
          <ShareResult
            seat={2}
            place={1}
            players={4}
            capital={3833}
            clockMs={900_000}
            skin="skin.fantasy"
            look={undefined}
            say={() => undefined}
            draw={(facts) => {
              drawn.push(facts);
              return Promise.resolve(new Blob(['x'], { type: 'image/png' }));
            }}
          />
        </SeatColoursProvider>
      </I18nProvider>,
    ),
  );
  await act(async () => {
    document.querySelector<HTMLElement>('[data-testid="results-share"]')?.click();
    await new Promise((r) => setTimeout(r, 0));
  });
  expect(drawn.map((f) => f.player)).toEqual([1]);
});
