// @vitest-environment jsdom
/** Audit findings closed by half: the refund on the hub (З1040) and what is new in «Профіль» (З1042). */
import { act, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ACH_SEEN_KEY, achievementsSeen, newAchievements } from '../profile/achievementNews.ts';
import { RefundNotice } from '../shop/RefundNotice.tsx';
import { HubNews } from './HubNews.tsx';
import { HubTabBar } from './HubNav.tsx';
import { Profile } from './Profile.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HOUR = 60 * 60_000;
const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();
const ach = (id: string, unlockedAt: string | null) => ({ id, count: 1, target: 1, unlockedAt });

const server = (o: { refunded?: string[]; achievements?: unknown[]; down?: boolean }) =>
  vi.fn<typeof fetch>(async (url) => {
    const u = String(url);
    if (o.down === true) throw new Error('offline');
    if (u.endsWith('/api/items'))
      return Response.json({ owned: [], wanted: [], refunded: o.refunded ?? [] });
    if (u.endsWith('/api/profile/achievements'))
      return Response.json({ achievements: o.achievements ?? [] });
    if (u.endsWith('/api/profile/appearance')) return Response.json({ appearance: {} });
    return new Response(null, { status: 503 });
  });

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
const render = async (el: ReactNode): Promise<void> => {
  act(() => root.render(<I18nProvider locale="uk">{el}</I18nProvider>));
  for (let i = 0; i < 10; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe('З1040: a refund is said on the hub', () => {
  it('names the item; «Зрозуміло» counts in «Скіни» too, and the other way round', async () => {
    const f = server({ refunded: ['skin.test'] });
    await render(<HubNews fetchFn={f} onAchievements={() => {}} />);
    expect(q('hub-refunded')?.textContent).toContain('Гроші за «skin.test» повернуто');
    act(() => q('hub-refunded-ok')?.click());
    expect(q('hub-refunded')).toBeNull();
    await render(<RefundNotice refunded={['skin.test', 'skin.other']} testId="skins-refunded" />);
    expect(q('skins-refunded')?.textContent).toContain('skin.other');
    act(() => q('skins-refunded-ok')?.click());
    await render(<HubNews fetchFn={f} onAchievements={() => {}} />);
    expect(q('hub-refunded')).toBeNull();
  });

  it('stays quiet beside «Скіни», without a session and without an answer', async () => {
    const f = server({ refunded: ['skin.test'] });
    await render(<HubNews hidden fetchFn={f} onAchievements={() => {}} />);
    expect(q('hub-refunded')).toBeNull();
    const told = vi.fn();
    await render(<HubNews key="down" fetchFn={server({ down: true })} onAchievements={told} />);
    expect(q('hub-refunded')).toBeNull();
    expect(told).not.toHaveBeenCalled();
    localStorage.clear();
    const none = server({});
    await render(<HubNews key="none" fetchFn={none} onAchievements={told} />);
    expect(none).not.toHaveBeenCalled();
  });
});

describe('З1042: new achievements', () => {
  it('a device without a visit counts the last day, later ones count from the visit', () => {
    const list = [ach('G01', ago(HOUR)), ach('G02', ago(48 * HOUR)), ach('G03', null)];
    expect(newAchievements(list)).toEqual(['G01']);
    achievementsSeen(list);
    expect(newAchievements(list)).toEqual([]);
    expect(newAchievements([...list, ach('S01', ago(HOUR / 2))])).toEqual(['S01']);
  });

  it('an older list never moves the visit back', () => {
    achievementsSeen([ach('G01', ago(HOUR))]);
    const at = localStorage.getItem(ACH_SEEN_KEY);
    achievementsSeen([ach('G02', ago(48 * HOUR))]);
    expect(localStorage.getItem(ACH_SEEN_KEY)).toBe(at);
  });

  it('the number on «Профіль»; there they are first, unfolded and marked; then it goes', async () => {
    const f = server({
      achievements: [ach('G01', ago(HOUR)), ach('G02', ago(48 * HOUR)), ach('S01', null)],
    });
    function Hub({ open }: { open: boolean }) {
      const [n, setN] = useState(0);
      return (
        <>
          <HubNews fetchFn={f} onAchievements={setN} />
          {open && <Profile onBack={() => {}} fetchFn={f} onAchievementsSeen={() => setN(0)} />}
          <HubTabBar current="play" onSelect={() => {}} achievements={n} />
        </>
      );
    }
    await render(<Hub open={false} />);
    expect(q('open-profile')?.textContent).toContain('Нові досягнення: 1');
    await render(<Hub open />);
    expect(q('open-profile')?.textContent).toBe('Профіль');
    const groups = [...host.querySelectorAll<HTMLDetailsElement>('[data-testid=ach-group]')];
    expect(groups.map((g) => g.open)).toEqual([true, false]);
    const rows = [...host.querySelectorAll('[data-testid=achievement]')];
    expect(rows.map((r) => r.querySelector('.rl-badge')?.textContent ?? null)).toEqual([
      'Нове',
      null,
      null,
    ]);
    // The next visit: nothing new.
    await render(<Hub open={false} />);
    await render(<Hub open />);
    expect(host.querySelector('.rl-badge')).toBeNull();
  });
});
