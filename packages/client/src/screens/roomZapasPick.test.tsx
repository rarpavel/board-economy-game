// @vitest-environment jsdom
/**
 * Clarity check r3: «"Запас": базова частина 60 с» beside «на старті: 7:40» read by no one (2 of 2 readers could not
 * say what 120 s would change). The select offers the start total itself, and no «базова частина».
 */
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

function render(locale: 'uk' | 'en'): HTMLElement {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale={locale}>
        <WaitingRoom
          lobby={LOBBY}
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

describe('room «Запас» select', () => {
  it('shows the start total in minutes (1 min + 40 min / 8 = 6 хв), not a base part', () => {
    const host = render('uk');
    const box = host.querySelector('[data-testid="room-settings"]');
    const text = box?.textContent ?? '';
    expect(text).toContain('«Запас» на старті');
    expect(text).toContain('6 хв');
    expect(text).toContain('6 хв 30 с');
    expect(text).not.toContain('6:00');
    expect(text).not.toContain('базова частина');
    expect(host.querySelector('[data-testid="zapas-total"]')?.textContent).toBe(
      'З «Запасу» йде час, коли думаєш над ходом довше 12 с',
    );
  });

  it('EN reads the same way', () => {
    const text = render('en').querySelector('[data-testid="room-settings"]')?.textContent ?? '';
    expect(text).toContain('Spare time at the start');
    expect(text).toContain('6 min');
    expect(text).not.toContain('base part');
  });
});
