// @vitest-environment jsdom
/**
 * Scenario audit r4 group 5 H-1 (spec §25 З174, D438): a 13–17 player read «Інші бачать тебе як «Гравець 3»» while
 * the others saw their alias «Бухта 0932». The line names the alias the room sends (`selfAlias`).
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ServerMessage } from '@rollisle/protocol';
import { expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { applyMessage, emptySession } from '../net/session.ts';
import { WaitingRoom } from '../screens/WaitingRoom.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LOBBY: Extract<ServerMessage, { type: 'lobby' }> = {
  type: 'lobby',
  code: 'ABC234',
  host: 0,
  you: 2,
  seats: 4,
  members: [
    { slot: 0, connected: true },
    { slot: 2, connected: true },
  ],
};

function seenAs(locale: 'uk' | 'en', selfAlias: string | null): string | null {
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
          nicks={[
            { slot: 0, nick: 'Степан' },
            { slot: 2, nick: null },
          ]}
          ownNick="Мілана"
          selfAlias={selfAlias}
        />
      </I18nProvider>,
    ),
  );
  const out = host.querySelector('[data-testid="seen-as"]')?.textContent ?? null;
  act(() => root.unmount());
  return out;
}

it('names the alias the others see', () => {
  expect(seenAs('uk', 'Бухта 0932')).toBe('Інші бачать тебе як «Бухта 0932»');
  expect(seenAs('en', 'Cove 0932')).toBe('Others see you as Cove 0932');
});

it('falls back to the seat number while the room has not said (an older server)', () => {
  expect(seenAs('uk', null)).toBe('Інші бачать тебе як «Гравець 3»');
});

it('the session keeps the alias the room sends', () => {
  const s = applyMessage(emptySession('m1'), { type: 'selfAlias', nick: 'Бухта 0932' });
  expect(s.selfAlias).toBe('Бухта 0932');
});
