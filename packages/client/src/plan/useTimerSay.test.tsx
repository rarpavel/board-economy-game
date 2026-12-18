// @vitest-environment jsdom
/** Issue 106: «Залишилось 10 / 5 секунд» of the own deadline, once each. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { OnlineSay } from './OnlineSay.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import type { Say } from './announce.ts';
import { useTimerSay } from './useTimerSay.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const t = createTranslator('uk');

const session = (
  deadlines: { scope: string; seat: number | null; msLeft: number }[],
): RoomSession =>
  ({
    ...emptySession('m'),
    welcome: { seat: 1 },
    timers: { type: 'timers', seq: 1, clockMs: 0, limitMs: 3_600_000, deadlines },
  }) as unknown as RoomSession;

function Probe({ s, push }: { s: RoomSession; push: (say: Say | null) => void }) {
  useTimerSay(s, t, push);
  return null;
}

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

const said = (push: ReturnType<typeof vi.fn>): string[] =>
  push.mock.calls.flatMap(([say]) => (say === null ? [] : [(say as Say).text]));

describe('useTimerSay (issue 106)', () => {
  it('says 10 and 5 seconds of the own step once each, assertively', () => {
    const push = vi.fn();
    act(() =>
      root.render(
        <Probe s={session([{ scope: 'turnStep', seat: 1, msLeft: 12_000 }])} push={push} />,
      ),
    );
    act(() => void vi.advanceTimersByTime(12_500));
    expect(said(push)).toEqual([
      t('ui.a11y.say.left', { sec: 10 }),
      t('ui.a11y.say.left', { sec: 5 }),
    ]);
    expect(push.mock.calls.find(([s]) => s !== null)?.[0]).toMatchObject({ level: 'assertive' });
  });

  it("keeps quiet for another seat's deadline and for an auction", () => {
    const push = vi.fn();
    act(() =>
      root.render(
        <Probe
          s={session([
            { scope: 'turnStep', seat: 2, msLeft: 12_000 },
            { scope: 'auction', seat: 1, msLeft: 12_000 },
          ])}
          push={push}
        />,
      ),
    );
    act(() => void vi.advanceTimersByTime(12_500));
    expect(said(push)).toEqual([]);
  });

  it('a fresh timers message that lands past a mark still says it once', () => {
    const push = vi.fn();
    act(() =>
      root.render(<Probe s={session([{ scope: 'debt', seat: 1, msLeft: 11_000 }])} push={push} />),
    );
    act(() => void vi.advanceTimersByTime(500));
    act(() =>
      root.render(<Probe s={session([{ scope: 'debt', seat: 1, msLeft: 9_000 }])} push={push} />),
    );
    act(() => void vi.advanceTimersByTime(500));
    expect(said(push)).toEqual([t('ui.a11y.say.left', { sec: 10 })]);
  });
});

describe('OnlineSay (issue 106)', () => {
  it("says «Зв'язок відновлено» only when a drop ends", () => {
    const view = (dropped: boolean) => (
      <I18nProvider locale="uk">
        <OnlineSay dropped={dropped} />
      </I18nProvider>
    );
    act(() => root.render(view(false)));
    expect(host.textContent).toBe('');
    act(() => root.render(view(true)));
    expect(host.textContent).toBe('');
    act(() => root.render(view(false)));
    expect(host.textContent).toBe(t('ui.a11y.say.online'));
  });
});
