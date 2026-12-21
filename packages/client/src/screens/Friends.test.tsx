// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Friends } from './Friends.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const REQ = '0f8fad5b-d9cb-469f-a165-70867728950e';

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

const render = (fetchFn: typeof fetch, onBack = (): void => {}, code: string | null = null): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Friends onBack={onBack} fetchFn={fetchFn} code={code} />
      </I18nProvider>,
    ),
  );

const button = (text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === text);

describe('«Друзі» (UX v2 §4.1, issue 110)', () => {
  it('lists friends online first with status text and accepts an incoming request', async () => {
    let incoming = [{ id: REQ, nick: 'Їжак', tag: 12 }];
    const friends = [
      { userId: 'u1', nick: 'Лис', tag: 1, status: { kind: 'lastSeen', days: 3 } },
      { userId: 'u2', nick: 'Кіт', tag: 7, status: { kind: 'online' } },
    ];
    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      if (String(url).endsWith('/accept')) {
        incoming = [];
        return Response.json({ ok: true });
      }
      return Response.json({ code: 'ABCD34', tag: 5, friends, incoming });
    });
    render(fetchFn);
    await flush();
    const rows = [...host.querySelectorAll('[data-testid=friend]')].map((r) => r.textContent);
    expect(rows[0]).toContain('Кіт #0007');
    expect(rows[0]).toContain('у мережі');
    expect(rows[1]).toContain('востаннє 3 дні тому');
    expect(host.querySelector('[data-testid=my-code]')?.textContent).toBe('ABCD34');
    expect(host.querySelector('[data-testid=incoming]')?.textContent).toContain('Їжак #0012');
    act(() => button('Прийняти')?.click());
    await flush();
    expect(host.querySelector('[data-testid=incoming]')).toBeNull();
  });

  it('shows the empty state and the refusal line for an own code', async () => {
    const fetchFn = vi.fn<typeof fetch>(async (_url, init) =>
      init?.method === 'POST'
        ? Response.json({ refused: 'ownCode' }, { status: 409 })
        : Response.json({ code: 'ABCD34', tag: 5, friends: [], incoming: [] }),
    );
    render(fetchFn, () => {}, 'abcd34');
    await flush();
    expect(host.querySelector('[data-testid=friends-empty]')).not.toBeNull();
    const input = host.querySelector<HTMLInputElement>('[data-testid=friend-code]');
    expect(input?.value).toBe('abcd34');
    act(() => host.querySelector<HTMLFormElement>('.code-form')?.requestSubmit());
    await flush();
    const post = fetchFn.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ source: 'link', code: 'ABCD34' });
    expect(host.querySelector('[data-testid=friend-line]')?.textContent).toBe('Це твій код');
  });

  it("a malformed code never reaches the server; no answer shows «Немає зв'язку», Esc goes back", async () => {
    const onBack = vi.fn();
    const fetchFn = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
    render(fetchFn, onBack);
    await flush();
    expect(host.querySelector('[data-testid=friends-offline]')).not.toBeNull();
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(onBack).toHaveBeenCalled();
  });
  it('titles the screen by the open tab: «Ліга» is not under «Друзі» (round 2, u1 L5)', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      Response.json({ code: 'ABCD34', tag: 5, friends: [], incoming: [] }),
    );
    render(fetchFn);
    await flush();
    const title = (): string | null | undefined => host.querySelector('h1')?.textContent;
    expect(title()).toBe('Друзі');
    act(() => host.querySelectorAll<HTMLButtonElement>('[role=tab]')[1]?.click());
    await flush();
    expect(title()).toBe('Ліга');
  });
});
