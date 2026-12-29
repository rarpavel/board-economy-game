// @vitest-environment jsdom
/** Spec §25 З900, З901: the expert level and its bots' characters in the client. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parseBotLevel } from '../net/botLevel.ts';
import { applyMessage, emptySession } from '../net/session.ts';
import { PlayerPanel } from './PlayerPanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('expert level', () => {
  it('the server names it in `full`, beside the values an older client reads', () => {
    const full = { level: 'expert', lock: null, effective: 'expert' };
    expect(parseBotLevel({ level: 'medium', lock: null, effective: 'medium', full })).toEqual(full);
  });

  it('the room says it after `medium`; the next level message ends it', () => {
    let s = applyMessage(emptySession('m'), { type: 'lobbyBotLevel', level: 'medium' });
    s = applyMessage(s, { type: 'lobbyBotExpert' });
    expect(s.lobbyBotLevel).toBe('expert');
    s = applyMessage(s, { type: 'lobbyBotLevel', level: 'medium' });
    expect(s.lobbyBotLevel).toBe('medium');
  });
});

describe('a bot character on its card', () => {
  it('shows for an expert bot only, not once a person took the seat', () => {
    const s = applyMessage(emptySession('m'), {
      type: 'botStyles',
      seats: [
        { seat: 1, style: 'trader' },
        { seat: 2, style: 'cautious' },
      ],
    });
    const state = {
      status: 'playing',
      turn: null,
      seats: [0, 1, 2, 3].map((seat) => ({ seat, cash: 500, role: null, status: 'active' })),
    } as unknown as State;
    const presence = new Map(
      ([0, 1, 2, 3] as const).map((seat) => [
        seat as number,
        { seat, connected: true, control: seat % 2 === 0 ? ('human' as const) : ('bot' as const) },
      ]),
    );
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <PlayerPanel
            state={state}
            you={0}
            compact
            presence={presence}
            holdings={new Map()}
            botStyles={new Map(s.botStyles.map((x) => [x.seat, x.style]))}
          />
        </I18nProvider>,
      ),
    );
    const styleOf = (seat: number): string | undefined => {
      const li = host.querySelector<HTMLLIElement>(`li[data-seat="${seat}"]`);
      act(() => li?.querySelector<HTMLButtonElement>('.avatar-menu')?.click());
      return li?.querySelector('[data-testid="bot-style"]')?.textContent ?? undefined;
    };
    expect(styleOf(1)).toBe('Торговець: часто пропонує обміни');
    expect(styleOf(2)).toBeUndefined();
    expect(styleOf(3)).toBeUndefined();
    act(() => root.unmount());
    host.remove();
  });
});
