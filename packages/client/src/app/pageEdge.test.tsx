// @vitest-environment jsdom
/** З1032: on iOS the open screen's colour goes to the page, so the strip under the clock takes it; elsewhere never. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { usePageEdge } from './pageEdge.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
beforeEach(() => {
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
const ios = (yes: boolean) =>
  vi.stubGlobal('CSS', { supports: (p: string) => yes && p === '-webkit-touch-callout' });

function Screen({ css }: { css: string | null }) {
  usePageEdge(css);
  return null;
}
/** `key`: another colour is another screen, so the old one closes as the new one opens. */
const show = (css: string | null) => act(() => root.render(<Screen key={css} css={css} />));
const page = () => [
  document.documentElement.style.backgroundColor,
  document.body.style.backgroundColor,
];

it('iOS: the page takes the colour of the open screen, follows it to the next one and drops it at the end', () => {
  ios(true);
  show('red');
  expect(page()).toEqual(['red', 'red']);
  show('blue');
  expect(page()).toEqual(['blue', 'blue']);
  show(null);
  expect(page()).toEqual(['', '']);
});

function Layer({ css }: { css: string }) {
  usePageEdge(css, 'layer');
  return null;
}
function Under({ layer }: { layer: boolean }) {
  usePageEdge('red');
  return layer ? <Layer css="blue" /> : null;
}

it('iOS: a layer over the screen wins, also when both open at once', () => {
  ios(true);
  act(() => root.render(<Under layer />));
  expect(page()).toEqual(['blue', 'blue']);
  act(() => root.render(<Under layer={false} />));
  expect(page()).toEqual(['red', 'red']);
});

it('elsewhere the page keeps its background', () => {
  ios(false);
  show('red');
  expect(page()).toEqual(['', '']);
});
