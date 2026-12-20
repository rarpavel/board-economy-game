// @vitest-environment jsdom
/**
 * UI redesign S10 (persona playtest L6, H6): the nick step has one «Далі»; a typed nick is saved before the step ends,
 * and a refused nick keeps the player on the step with the reason.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

async function toNickStep(onDone: () => void): Promise<void> {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Onboarding onDone={onDone} />
      </I18nProvider>,
    ),
  );
  act(() => button('Українська')?.click());
  act(() => setValue(q('birth-month') as HTMLSelectElement, '3', 'change'));
  act(() => setValue(q('birth-year') as HTMLSelectElement, '2000', 'change'));
  await act(async () => button('Далі')?.click());
  expect(q('nick')?.textContent).toBe('Водоспад 8877');
}

describe('nick step (S10)', () => {
  it('shows progress dots and no separate «Зберегти»', async () => {
    await toNickStep(() => undefined);
    expect(host.querySelectorAll('.rl-onb-dots i')).toHaveLength(3);
    expect(host.querySelector('.rl-onb-dots .on')).toBe(host.querySelectorAll('.rl-onb-dots i')[2]);
    expect(button('Зберегти')).toBeUndefined();
  });

  it('«Далі» with an empty field keeps the shown nick and ends the step', async () => {
    const onDone = vi.fn();
    await toNickStep(onDone);
    await act(async () => button('Далі')?.click());
    expect(changeNick).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledOnce();
    expect(track).toHaveBeenCalledWith('onboarding_step', { step: 'nick', action: 'done' });
  });

  it('«Далі» saves a typed nick first, then ends the step', async () => {
    const onDone = vi.fn();
    changeNick.mockResolvedValue({ ok: true, nick: 'Meeple' });
    await toNickStep(onDone);
    act(() => setValue(q('nick-input') as HTMLInputElement, 'Meeple', 'input'));
    await act(async () => button('Далі')?.click());
    expect(changeNick).toHaveBeenCalledWith('http://test', 'guest-tok', { nick: 'Meeple' }, 'uk');
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('a refused nick keeps the step open with the reason', async () => {
    const onDone = vi.fn();
    changeNick.mockResolvedValue({ ok: false, error: 'denied' });
    await toNickStep(onDone);
    act(() => setValue(q('nick-input') as HTMLInputElement, 'bad', 'input'));
    await act(async () => button('Далі')?.click());
    expect(onDone).not.toHaveBeenCalled();
    expect(q('nick-error')?.textContent).toBe('Цей нік не можна, спробуй інший');
    expect(q('nick-input')?.getAttribute('aria-invalid')).toBe('true');
  });
  it('a double tap saves once and ends the step once', async () => {
    const onDone = vi.fn();
    changeNick.mockResolvedValue({ ok: true, nick: 'Meeple' });
    await toNickStep(onDone);
    act(() => setValue(q('nick-input') as HTMLInputElement, 'Meeple', 'input'));
    await act(async () => {
      button('Далі')?.click();
      button('Далі')?.click();
    });
    expect(changeNick).toHaveBeenCalledOnce();
    expect(onDone).toHaveBeenCalledOnce();
  });
});
