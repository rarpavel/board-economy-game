// @vitest-environment jsdom
/** Spec §25 З1020: among the ways to play, the card says whether today's challenge is still ahead. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { dayOf } from '@rollisle/protocol/day';
import { expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ChallengeCard } from './ChallengeCard.tsx';
import { markDailyPassed } from './progress.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("says that today's challenge waits, and once passed that it is", () => {
  localStorage.clear();
  const line = (): string | null | undefined => {
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ChallengeCard onOpen={() => undefined} />
        </I18nProvider>,
      ),
    );
    const text = host.querySelector('[data-testid="daily-line"]')?.textContent;
    act(() => root.unmount());
    return text;
  };
  expect(line()).toBe('Випробування дня чекає на тебе');
  markDailyPassed(dayOf(new Date()), 6);
  expect(line()).toBe('Випробування дня пройдено, завтра буде нове');
});
