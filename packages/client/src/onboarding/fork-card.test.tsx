// @vitest-environment jsdom
/**
 * The solo fork card (#95 decision 4, UI redesign S10): one tap from each answer to a match, the fork's analytics
 * events (texts-v1 §10), and an answer kept when the card goes away and comes back.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Fork, forkPending, markForkPending } from './Fork.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
  markForkPending(localStorage);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const button = (name: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === name);

function show(onDone: (next: string) => void, track: (e: unknown) => void): void {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Fork onDone={onDone} track={track} />
      </I18nProvider>,
    ),
  );
}

describe('solo fork card', () => {
  it('«Так, почати навчальну партію» starts the first game at once and is not offered again', () => {
    const onDone = vi.fn();
    const track = vi.fn();
    show(onDone, track);
    act(() => button('Так, почати навчальну партію')?.click());
    expect(onDone).toHaveBeenCalledWith('firstGame');
    expect(track.mock.calls.map(([e]) => e)).toEqual([
      { step: 'fork', action: 'shown' },
      { step: 'fork', action: 'done', fork_answer: 'no' },
    ]);
    expect(forkPending(localStorage)).toBe(false);
  });

  it('«Так» → «3 відмінності» → «Грати» starts a match against bots', () => {
    const onDone = vi.fn();
    const track = vi.fn();
    show(onDone, track);
    act(() => button('Ні, лише коротко: чим ця гра інша')?.click());
    expect(host.querySelector('[data-testid=onb-diff]')).not.toBeNull();
    expect(onDone).not.toHaveBeenCalled();
    act(() => button('Грати')?.click());
    expect(onDone).toHaveBeenCalledWith('solo');
    expect(track).toHaveBeenLastCalledWith({ step: 'fork', action: 'done', fork_answer: 'yes' });
    expect(forkPending(localStorage)).toBe(false);
  });

  it('coming back after «Так» shows «3 відмінності» without asking or counting again', () => {
    const track = vi.fn();
    show(() => undefined, track);
    act(() => button('Ні, лише коротко: чим ця гра інша')?.click());
    act(() => root.render(<></>));
    show(() => undefined, track);
    expect(host.querySelector('[data-testid=onb-diff]')).not.toBeNull();
    expect(track).toHaveBeenCalledTimes(2);
  });
});
