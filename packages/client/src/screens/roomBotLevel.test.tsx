// @vitest-environment jsdom
/** Issue 97 decision 5: the room's bot level, read-only in the waiting room's settings. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { applyMessage, emptySession } from '../net/session.ts';
import { WaitingRoom } from './WaitingRoom.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LOBBY: Extract<ServerMessage, { type: 'lobby' }> = {
  type: 'lobby',
  code: 'ABC234',
  host: 0,
  you: 1,
  seats: 4,
  members: [
    { slot: 0, connected: true },
    { slot: 1, connected: true },
  ],
  settings: {
    limitMin: 40,
    stepSec: 15,
    reserveSec: 60,
    calmPace: false,
    learningPace: false,
    noTimers: false,
  },
};

describe('room bot level', () => {
  it('the session keeps the last level', () => {
    let s = emptySession('m1');
    expect(s.lobbyBotLevel).toBeNull();
    s = applyMessage(s, { type: 'lobbyBotLevel', level: 'intermediate' });
    expect(s.lobbyBotLevel).toBe('intermediate');
  });

  it('shows in the settings once the room says', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const render = (botLevel: 'easy' | 'medium' | null) =>
      act(() =>
        root.render(
          <I18nProvider locale="uk">
            <WaitingRoom
              lobby={LOBBY}
              link="https://x/r/ABC234"
              onStart={() => undefined}
              onKick={() => undefined}
              onLeave={() => undefined}
              botLevel={botLevel}
            />
          </I18nProvider>,
        ),
      );
    render(null);
    expect(host.querySelector('[data-testid="room-bot-level"]')).toBeNull();
    render('easy');
    expect(host.querySelector('[data-testid="room-bot-level"]')?.textContent).toBe('Боти: легкі');
    render('medium');
    expect(host.querySelector('[data-testid="room-bot-level"]')?.textContent).toBe('Боти: середні');
    act(() => root.unmount());
  });
});
