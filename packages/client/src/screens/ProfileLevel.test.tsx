// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Profile } from './Profile.tsx';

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

const render = (progress: unknown): void => {
  const fetchFn = vi.fn<typeof fetch>(async (url) => {
    const u = String(url);
    if (u.endsWith('/api/profile/progress')) return Response.json(progress);
    if (u.endsWith('/api/items')) return Response.json({ owned: [] });
    return Response.json({ appearance: {} });
  });
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Profile onBack={() => {}} fetchFn={fetchFn} />
      </I18nProvider>,
    ),
  );
};

describe('level in the profile hero (UI redesign S9)', () => {
  it('shows the level and the XP to the next one', async () => {
    render({ level: 3, stars: 0, xpTotal: 530, xp: 190, next: 230 });
    await flush();
    expect(host.querySelector('[data-testid=profile-level]')?.textContent).toBe(
      'Рів. 3190 / 230 XP до рівня 4',
    );
  });
  it('level 30 shows only the level', async () => {
    render({ level: 30, stars: 1, xpTotal: 18_000, xp: 0, next: null });
    await flush();
    expect(host.querySelector('[data-testid=profile-level]')?.textContent).toBe('Рів. 30');
  });
  it('no level without an answer', async () => {
    render(null);
    await flush();
    expect(host.querySelector('[data-testid=profile-level]')).toBeNull();
  });
});
