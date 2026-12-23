// @vitest-environment jsdom
/**
 * Scenario audit r1 group 6: the banner lands on the linking steps (F1-H1), «Перенести сесію» in «Акаунт» (F3-H2), how
 * to change one's mind after «Видалити назавжди» (F5-H1), «Увійти» from the first launch step (F5-H2), and «Змінити нік»
 * in «Профіль» (F6-H1).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { AccountApi } from '../net/account.ts';
import { Onboarding } from '../onboarding/Onboarding.tsx';
import { NickEdit } from '../profile/NickEdit.tsx';
import { AccountSection } from './AccountSection.tsx';
import { DeleteAccount } from './DeleteAccount.tsx';

const changeNick = vi.hoisted(() => vi.fn());
const transferCode = vi.hoisted(() => vi.fn());

vi.mock('../app/endpoint.ts', () => ({
  ENDPOINT: 'http://test',
  TOKENS: {
    get: async () => 'tok',
    set: async () => undefined,
    clear: async () => undefined,
  },
}));
vi.mock('../net/guest.ts', () => ({ signInAfterAgeStep: async () => 'Водоспад 8877' }));
vi.mock('../net/profile.ts', () => ({ changeNick }));
vi.mock('../net/sessionTransfer.ts', async (real) => ({
  ...(await real<typeof import('../net/sessionTransfer.ts')>()),
  requestTransferCode: transferCode,
}));
vi.mock('../analytics/instance.ts', () => ({ analytics: () => ({ track: () => undefined }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.clear();
  changeNick.mockReset();
  transferCode.mockReset();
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
const flush = () => act(async () => new Promise((r) => setTimeout(r, 0)));
function setValue(el: HTMLInputElement | HTMLSelectElement, value: string, event: string): void {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set?.call(el, value);
  el.dispatchEvent(new Event(event, { bubbles: true }));
}
const render = (el: React.ReactNode) =>
  act(() => root.render(<I18nProvider locale="uk">{el}</I18nProvider>));

const guestApi = (guest: boolean): AccountApi =>
  ({
    isGuest: async () => guest,
    linkedProviders: async () => new Set<string>(),
    deleteAccount: async () => ({ deleted: 'later', at: new Date('2026-12-29T12:00:00Z') }),
  }) as unknown as AccountApi;

describe('«Акаунт» (g6)', () => {
  it('F1-H1: from the banner a guest lands on the email field, scrolled into view', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<AccountSection api={guestApi(true)} providers={[]} focus />);
    await flush();
    expect(q('link-email')).not.toBeNull();
    expect(scroll).toHaveBeenCalled();
  });

  it('without the banner the guest sees «Зберегти прогрес» first', async () => {
    render(<AccountSection api={guestApi(true)} providers={[]} />);
    await flush();
    expect(q('account-link')?.textContent).toBe('Зберегти прогрес');
    expect(q('link-email')).toBeNull();
  });

  it('F3-H2: «Перейти на інший пристрій» (menus clarity r1 M6) is in «Акаунт» and gives the code', async () => {
    transferCode.mockResolvedValue({ ok: true, code: 'B4JB3X', expiresAt: new Date() });
    render(<AccountSection api={guestApi(false)} providers={[]} />);
    await flush();
    const transfer = q('account')?.querySelector('[data-testid=transfer-settings] button');
    expect(transfer?.textContent).toBe('Перейти на інший пристрій');
    await act(async () => (transfer as HTMLElement).click());
    expect(q('transfer-code')?.textContent).toContain('B4JB3X');
  });

  it('clarity H4: the confirm block first says nothing is deleted yet', async () => {
    render(<DeleteAccount api={guestApi(false)} guest={false} onCancel={() => undefined} />);
    await flush();
    expect(q('delete-account')?.firstElementChild?.textContent).toBe('Акаунт ще не видалено');
    expect(q('delete-cancel')).not.toBeNull();
  });

  it("F5-H1: after «Видалити назавжди» the screen says how to change one's mind", async () => {
    render(<DeleteAccount api={guestApi(false)} guest={false} onCancel={() => undefined} />);
    act(() => (q('delete-agree')?.querySelector('input') ?? q('delete-agree'))?.click());
    await act(async () => q('delete-forever')?.click());
    expect(q('delete-scheduled')).not.toBeNull();
    expect(q('delete-undo')?.textContent).toContain('Скасувати видалення');
  });
});

describe('«Увійти» from the first step (g6 F5-H2)', () => {
  it('language → age with the note → sign-in, not the nick step', async () => {
    render(<Onboarding onDone={() => undefined} />);
    expect(q('onb-sign-in-first')?.textContent).toBe('Вже маєш акаунт? Увійти');
    act(() => q('onb-sign-in-first')?.click());
    expect(q('onb-sign-in-age')).not.toBeNull();
    act(() => setValue(q('birth-month') as HTMLSelectElement, '3', 'change'));
    act(() => setValue(q('birth-year') as HTMLSelectElement, '2000', 'change'));
    await act(async () => button('Далі')?.click());
    expect(host.textContent).toContain('Вхід в акаунт');
    expect(q('nick')).toBeNull();
  });
});

describe('«Змінити нік» (g6 F6-H1)', () => {
  it('a typed nick goes to the server and replaces the shown one; a refusal says why', async () => {
    const onChanged = vi.fn();
    render(<NickEdit nick="Оля" onChanged={onChanged} />);
    act(() => q('nick-edit')?.click());
    changeNick.mockResolvedValueOnce({ ok: false, error: 'denied' });
    act(() => setValue(q('nick-edit-input') as HTMLInputElement, 'bad', 'input'));
    await act(async () => q('nick-save')?.click());
    expect(q('nick-edit-error')?.textContent).toBe('Цей нік не можна, спробуй інший');
    changeNick.mockResolvedValueOnce({ ok: true, nick: 'Ольга' });
    act(() => setValue(q('nick-edit-input') as HTMLInputElement, 'Ольга', 'input'));
    await act(async () => q('nick-save')?.click());
    expect(changeNick).toHaveBeenLastCalledWith(
      'http://test',
      'tok',
      { nick: 'Ольга' },
      'uk',
      expect.any(Function),
    );
    expect(onChanged).toHaveBeenCalledWith('Ольга');
    expect(q('nick-form')).toBeNull();
  });
});
