// @vitest-environment jsdom
/**
 * Scenario audit r2 group 7 L-2: «Далі» on the age step without a month or a year marks the empty field and takes
 * focus to it, so the player hears and sees what is missing.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Onboarding } from './Onboarding.tsx';

const changeNick = vi.hoisted(() => vi.fn());
const track = vi.hoisted(() => vi.fn());

vi.mock('../app/endpoint.ts', () => ({
  ENDPOINT: 'http://test',
  TOKENS: {
    get: async () => 'guest-tok',
    set: async () => undefined,
    clear: async () => undefined,
  },
}));
vi.mock('../net/guest.ts', () => ({ signInAfterAgeStep: async () => 'Водоспад 8877' }));
vi.mock('../net/profile.ts', () => ({ changeNick }));
vi.mock('../analytics/instance.ts', () => ({ analytics: () => ({ track }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
  changeNick.mockReset();
  track.mockReset();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid=${id}]`);
const button = (name: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === name);

/** React listens to the native value setter, not to a plain assignment. */
function setValue(el: HTMLInputElement | HTMLSelectElement, value: string, event: string): void {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set?.call(el, value);
  el.dispatchEvent(new Event(event, { bubbles: true }));
}

function show(): void {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Onboarding onDone={() => undefined} />
      </I18nProvider>,
    ),
  );
  act(() => button('Українська')?.click());
}

it('«Далі» with neither field marks the month and focuses it', async () => {
  show();
  await act(async () => button('Далі')?.click());
  expect(document.activeElement).toBe(q('birth-month'));
  expect(q('birth-month')?.getAttribute('aria-invalid')).toBe('true');
  expect(q('birth-year')?.getAttribute('aria-invalid')).toBe('true');
});

it('with the month set, «Далі» focuses the year, and the month is no longer marked', async () => {
  show();
  act(() => setValue(q('birth-month') as HTMLSelectElement, '3', 'change'));
  await act(async () => button('Далі')?.click());
  expect(document.activeElement).toBe(q('birth-year'));
  expect(q('birth-month')?.getAttribute('aria-invalid')).toBeNull();
  expect(q('birth-year')?.getAttribute('aria-invalid')).toBe('true');
});
