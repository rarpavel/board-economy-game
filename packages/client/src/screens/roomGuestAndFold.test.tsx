// @vitest-environment jsdom
/** Spec §25 З464, З465: a guest sees the seats before the code; the finer times fold under «Додатково». */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { WaitingRoom } from './WaitingRoom.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LOBBY: Extract<ServerMessage, { type: 'lobby' }> = {
  type: 'lobby',
  code: 'ABC234',
  host: 0,
  you: 0,
  seats: 4,
  members: [{ slot: 0, connected: true }],
  settings: {
    limitMin: 40,
    stepSec: 15,
    reserveSec: 60,
    calmPace: false,
    learningPace: false,
    noTimers: false,
  },
};

function render(patch: Partial<typeof LOBBY> = {}): HTMLElement {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <WaitingRoom
          lobby={{ ...LOBBY, ...patch }}
          link="https://x/r/ABC234"
          onStart={() => undefined}
          onKick={() => undefined}
          onLeave={() => undefined}
          botLevel={null}
        />
      </I18nProvider>,
    ),
  );
  return host;
}

const before = (host: HTMLElement, a: string, b: string): boolean => {
  const [x, y] = [a, b].map((q) => host.querySelector(q));
  if (x == null || y == null) throw new Error('not on screen');
  return (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
};
const GUEST = {
  you: 1,
  members: [
    { slot: 0, connected: true },
    { slot: 1, connected: true },
  ],
} as const;

describe('waiting room', () => {
  it('the host sees the code first, a guest the seats', () => {
    expect(before(render(), '.wr-code', '.wr-seats')).toBe(true);
    expect(before(render({ ...GUEST, members: [...GUEST.members] }), '.wr-seats', '.wr-code')).toBe(
      true,
    );
  });

  it('the clock and «Без таймерів» stay in view; the step, «Запас» and paces fold', () => {
    const host = render();
    const more = host.querySelector<HTMLDetailsElement>('[data-testid="room-more"]');
    expect(more?.open).toBe(false);
    expect(more?.querySelector('summary')?.textContent).toBe('Додатково');
    const folded = (id: string): boolean =>
      more?.querySelector(`[data-testid="${id}"]`) !== null &&
      more?.querySelector(`[data-testid="${id}"]`) !== undefined;
    for (const id of ['set-step', 'set-reserve', 'set-learning', 'set-calm'])
      expect(folded(id), id).toBe(true);
    for (const id of ['tempo-desc', 'set-limit', 'set-notimers'])
      expect(folded(id), id).toBe(false);
  });

  it('a pace that is on is named on the fold', () => {
    const settings = { ...LOBBY.settings, calmPace: true } as NonNullable<typeof LOBBY.settings>;
    const host = render({ settings });
    expect(host.querySelector('[data-testid="room-more"] summary')?.textContent).toBe(
      'Додатково · Спокійний темп',
    );
  });
});
