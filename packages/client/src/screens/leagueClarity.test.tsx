// @vitest-environment jsdom
/** Clarity audit (menus) for «Ліга»: M5 no medals for a week of zeros; the guest's call opens «Профіль → Акаунт». */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { League } from './League.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.setItem('rollisle.session', 'tok');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
});

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await act(async () => Promise.resolve());
};

const row = (i: number, points: number) => ({
  userId: `u${i}`,
  nick: `Гравець ${i + 1}`,
  place: i + 1,
  me: i === 0,
  points,
  wins: 0,
  matches: 0,
});

const show = (body: unknown, onLink?: () => void): void => {
  const fetchFn = vi.fn<typeof fetch>(async () => Response.json(body));
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <League fetchFn={fetchFn} {...(onLink === undefined ? {} : { onLink })} />
      </I18nProvider>,
    ),
  );
};

describe('«Ліга»: clarity', () => {
  it('M5: a week of zeros shows places without medals; points bring the medal back', async () => {
    show({
      tab: 'week',
      rows: [row(0, 4), row(1, 0), row(2, 0)],
      linkToCompete: false,
      resetsAt: null,
    });
    await flush();
    const places = [...host.querySelectorAll('[data-testid=league-row]')].map((r) =>
      r.getAttribute('data-place'),
    );
    expect(places).toEqual(['1', null, null]);
  });

  it("the guest's call is a button that opens the account", async () => {
    const onLink = vi.fn();
    show({ tab: 'week', rows: [row(0, 0)], linkToCompete: true, resetsAt: null }, onLink);
    await flush();
    expect(host.querySelector('[data-testid=league-guest]')?.textContent).toBe(
      "Прив'яжи вхід, щоб змагатися з друзями",
    );
    act(() => host.querySelector<HTMLButtonElement>('[data-testid=league-guest-link]')?.click());
    expect(onLink).toHaveBeenCalledOnce();
  });
});
