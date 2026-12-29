// @vitest-environment jsdom
/**
 * З1030: a player with an account signs in without giving an age: «Увійти» opens the sign-in from every step that has
 * it, no guest is made on the way, and who has no account goes on to the age step.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LEFT_KEY } from '../app/sessionCheck.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { AGE_KEY } from '../push/ask.ts';
import { Onboarding } from './Onboarding.tsx';

const signInAfterAgeStep = vi.hoisted(() => vi.fn(async () => 'Водоспад 8877'));
const token = vi.hoisted(() => ({ value: null as string | null }));
const social = vi.hoisted(() => vi.fn());
const cancelled = vi.hoisted(() => vi.fn());

vi.mock('../app/endpoint.ts', () => ({
  ENDPOINT: 'http://test',
  TOKENS: {
    get: async () => token.value,
    set: async (t: string) => void (token.value = t),
    clear: async () => void (token.value = null),
  },
}));
vi.mock('../net/guest.ts', async (real) => ({
  ...(await real<typeof import('../net/guest.ts')>()),
  signInAfterAgeStep,
}));
vi.mock('../net/shop.ts', async (real) => ({
  ...(await real<typeof import('../net/shop.ts')>()),
  shopConfig: async () => ({ logins: ['google', 'email'] }),
}));
vi.mock('../net/social.ts', async (real) => ({
  ...(await real<typeof import('../net/social.ts')>()),
  runSocial: social,
  cancelSocial: cancelled,
}));
vi.mock('../analytics/instance.ts', () => ({ analytics: () => ({ track: () => undefined }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const calls: { path: string; auth: string | null }[] = [];
beforeEach(() => {
  localStorage.clear();
  token.value = null;
  calls.length = 0;
  signInAfterAgeStep.mockClear();
  social.mockReset();
  cancelled.mockClear();
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push({ path, auth: new Headers(init?.headers).get('authorization') });
    return Response.json(path.endsWith('/sign-in/email-otp') ? { token: 'account' } : {});
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid=${id}]`);
const heading = () => host.querySelector('h1')?.textContent;
const tap = (id: string) => act(async () => q(id)?.click());
const press = (name: string) =>
  act(async () =>
    [...host.querySelectorAll('button')].find((b) => b.textContent === name)?.click(),
  );
function type(id: string, value: string): void {
  const el = q(id) as HTMLInputElement;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, value);
  act(() => void el.dispatchEvent(new Event('input', { bubbles: true })));
}
async function open(onDone = vi.fn()) {
  await act(async () =>
    root.render(
      <I18nProvider locale="uk">
        <Onboarding onDone={onDone} />
      </I18nProvider>,
    ),
  );
  return onDone;
}

for (const from of ['the language step', 'the age step'] as const)
  it(`from ${from}: straight to the sign-in by email, no age and no guest`, async () => {
    localStorage.setItem(AGE_KEY, 'adult');
    localStorage.setItem(LEFT_KEY, '1');
    const onDone = await open();
    if (from === 'the age step') {
      await press('Українська');
      expect(heading()).toBe('Місяць і рік народження');
      await tap('onb-sign-in-age-step');
    } else await tap('onb-sign-in-first');
    expect(heading()).toBe('Вхід в акаунт');
    expect(q('birth-year')).toBeNull();
    // The terms stand where the first data leaves the device.
    expect(q('legal-accept')).not.toBeNull();
    type('link-email', 'olha@example.com');
    await tap('link-send');
    expect(q('link-no-mail')).not.toBeNull();
    type('link-code', '123456');
    await tap('link-confirm');
    expect(onDone).toHaveBeenCalledWith(true);
    expect(token.value).toBe('account');
    expect(signInAfterAgeStep).not.toHaveBeenCalled();
    expect(calls.map((c) => c.path)).toEqual([
      '/api/auth/email-otp/send-verification-otp',
      '/api/auth/sign-in/email-otp',
    ]);
    expect(calls.every((c) => c.auth === null)).toBe(true);
    // An older answer on this device says nothing about the player who signed in.
    expect(localStorage.getItem(AGE_KEY)).toBeNull();
    expect(localStorage.getItem(LEFT_KEY)).toBeNull();
  });

it('a Google login without an account says so and leads to the age step', async () => {
  social.mockResolvedValue('noAccount');
  const onDone = await open();
  await tap('onb-sign-in-first');
  await tap('social-google');
  expect(q('link-line')?.textContent).toContain('ще немає акаунта. Почни гру');
  expect(onDone).not.toHaveBeenCalled();
  await tap('onb-sign-in-start');
  expect(heading()).toBe('Місяць і рік народження');
  expect(signInAfterAgeStep).not.toHaveBeenCalled();
});

it('«Скасувати» goes back to the step it was opened from', async () => {
  await open();
  await tap('onb-sign-in-first');
  await tap('link-cancel');
  expect(heading()).toBe('Мова гри');
  await press('Українська');
  await tap('onb-sign-in-age-step');
  await tap('link-cancel');
  expect(heading()).toBe('Місяць і рік народження');
});

it('leaving the sign-in screen ends the Google flow still open', async () => {
  social.mockReturnValue(new Promise(() => undefined));
  await open();
  await tap('onb-sign-in-first');
  await tap('social-google');
  expect(cancelled).not.toHaveBeenCalled();
  await tap('onb-sign-in-start');
  expect(cancelled).toHaveBeenCalledTimes(1);
});
