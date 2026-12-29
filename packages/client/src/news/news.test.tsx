// @vitest-environment jsdom
/** Spec §25 З720 (D67): the hub's «Що нового» card: who sees it, one tap per line, closed for good. */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analytics } from '../analytics/instance.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { InstallCard } from '../push/InstallCard.tsx';
import { listenInstall } from '../push/install.ts';
import { NewsCard } from './NewsCard.tsx';
import { NEWS, NEWS_SEEN_KEY, markNewsSeen, seenNews, type NewsItem } from './news.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
listenInstall();

let nudges = true;

describe('«Що нового» on the hub', () => {
  let host: HTMLDivElement;
  let root: Root;
  const open = vi.fn<(to: string) => void>();
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
  };
  const render = async (el: ReactNode): Promise<void> => {
    act(() => root.render(<I18nProvider locale="uk">{el}</I18nProvider>));
    await flush();
  };
  const q = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);
  const lines = (): number => q('news-card')?.querySelectorAll('li').length ?? 0;
  const tap = async (id: string): Promise<void> => {
    act(() => q(id)?.click());
    await flush();
  };
  const offerInstall = (): void => {
    const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => Promise.resolve(),
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    });
    act(() => void window.dispatchEvent(e));
  };

  beforeEach(() => {
    nudges = true;
    open.mockReset();
    localStorage.setItem('rollisle.session', 'tok');
    vi.spyOn(analytics(), 'consent').mockReturnValue('declined');
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => Response.json({ policy: { nudges } })),
    );
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    act(() => void window.dispatchEvent(new Event('appinstalled')));
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('a line opens its screen in one tap and leaves the card; the others stay', async () => {
    await render(<NewsCard newcomer={false} onOpen={open} />);
    expect(lines()).toBe(3);
    await tap('news-skins');
    expect(open).toHaveBeenCalledExactlyOnceWith('skins');
    expect(lines()).toBe(2);
    await render(<NewsCard key="again" newcomer={false} onOpen={open} />);
    expect(lines()).toBe(2);
    expect(q('news-skins')).toBeNull();
  });

  it('«Зрозуміло» closes it for good; a later line brings back only itself', async () => {
    await render(<NewsCard newcomer={false} onOpen={open} />);
    await tap('news-ok');
    expect(q('news-card')).toBeNull();
    await render(<NewsCard key="again" newcomer={false} onOpen={open} />);
    expect(q('news-card')).toBeNull();
    const next: NewsItem = { id: 'next', text: 'ui.news.music', icon: 'music', to: 'settings' };
    await render(<NewsCard key="next" newcomer={false} onOpen={open} news={[next, ...NEWS]} />);
    expect(lines()).toBe(1);
    expect(q('news-settings')).not.toBeNull();
  });

  it('a newcomer never sees it, and the first match does not make old things news', async () => {
    await render(<NewsCard newcomer={null} onOpen={open} />);
    expect(q('news-card')).toBeNull();
    expect(localStorage.getItem(NEWS_SEEN_KEY)).toBeNull();
    await render(<NewsCard newcomer={true} onOpen={open} />);
    expect(q('news-card')).toBeNull();
    await render(<NewsCard key="after" newcomer={false} onOpen={open} />);
    expect(q('news-card')).toBeNull();
  });

  it('never for 13–17, not while hidden or beside the consent question', async () => {
    nudges = false;
    await render(<NewsCard newcomer={false} onOpen={open} />);
    expect(q('news-card')).toBeNull();
    nudges = true;
    await render(<NewsCard key="b" newcomer={false} onOpen={open} hidden />);
    expect(q('news-card')).toBeNull();
    vi.mocked(analytics().consent).mockReturnValue('pending');
    await render(<NewsCard key="c" newcomer={false} onOpen={open} />);
    expect(q('news-card')).toBeNull();
  });

  it('the install card goes first, and its answer does not bring the news on the same visit', async () => {
    const hub = (key: string): ReactNode => (
      <div key={key}>
        <InstallCard />
        <NewsCard newcomer={false} onOpen={open} />
      </div>
    );
    offerInstall();
    await render(hub('a'));
    expect(q('install-card')).not.toBeNull();
    expect(q('news-card')).toBeNull();
    await tap('install-later');
    expect(q('install-card')).toBeNull();
    expect(q('news-card')).toBeNull();
    await render(hub('b'));
    expect(q('news-card')).not.toBeNull();
  });

  it('keeps only ids still in the list and survives an unreadable value', () => {
    localStorage.setItem(NEWS_SEEN_KEY, '{');
    expect(seenNews()).toEqual([]);
    localStorage.setItem(NEWS_SEEN_KEY, '["deleted"]');
    const first = NEWS[0]?.id ?? '';
    expect(markNewsSeen([first])).toEqual([first]);
    expect(new Set(NEWS.map((n) => n.id)).size).toBe(NEWS.length);
  });
});
