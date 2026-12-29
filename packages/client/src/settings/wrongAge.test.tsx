// @vitest-environment jsdom
/** DPIA К2 (spec §25 З840): «Вказано не той вік» gives a code and a letter with it, or says why there is none. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { OPERATOR_EMAIL } from '../legal/links.ts';
import { AccountApi } from '../net/account.ts';
import { WrongAge } from './WrongAge.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const $ = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);

async function press(answer: () => Response): Promise<ReturnType<typeof vi.fn>> {
  const fetchFn = vi.fn<typeof fetch>(async () => answer());
  const api = new AccountApi('', { get: async () => 'tok' } as never, fetchFn);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <WrongAge api={api} />
      </I18nProvider>,
    ),
  );
  expect($('wrong-age')?.textContent).toBe('Вказано не той вік');
  await act(async () => $('wrong-age')?.click());
  for (let i = 0; i < 6; i++) await act(async () => Promise.resolve());
  return fetchFn;
}

it('shows the code, until when, and a letter to support that carries it', async () => {
  const fetchFn = await press(() =>
    Response.json({ code: 'AGE-ABCDEFGH', expiresAt: '2027-01-05T12:00:00.000Z' }),
  );
  expect(String(fetchFn.mock.calls[0]?.[0])).toBe('/api/account/age-code');
  expect($('wrong-age-code')?.textContent).toContain('AGE-ABCDEFGH');
  expect($('wrong-age-code')?.textContent).toContain('5 січня 2027');
  const url = new URL($('wrong-age-mail')?.getAttribute('href') ?? '');
  expect(url.pathname).toBe(OPERATOR_EMAIL);
  expect(url.searchParams.get('subject')).toBe('Rollisle: вік');
  // The letter asks an open question: it puts no ready «I am an adult» in the player's mouth.
  expect(url.searchParams.get('body')).toBe('Код: AGE-ABCDEFGH\r\nЩо не так:\r\n');
  // Where no mail app opens, the same text is there to copy.
  expect($('report-text')).toBeNull();
  await act(async () => $('wrong-age-mail')?.click());
  expect(host.querySelector<HTMLTextAreaElement>('[data-testid="report-text"]')?.value).toBe(
    'Код: AGE-ABCDEFGH\nЩо не так:\n',
  );
});

it('too many codes, or no answer: a line instead of the letter', async () => {
  await press(() => Response.json({ retryAfterMs: 1 }, { status: 429 }));
  expect($('wrong-age-refused')?.textContent).toContain('за годину');
  await act(async () => root.render(null));
  await press(() => new Response(null, { status: 500 }));
  expect($('wrong-age-refused')).not.toBeNull();
  expect($('wrong-age-mail')).toBeNull();
});

it('a new code after a copy: the copy button does not say the new letter is copied', async () => {
  Object.assign(navigator, { clipboard: { writeText: async () => {} } });
  const codes = ['AGE-AAAAAAAA', 'AGE-BBBBBBBB'];
  await press(() => Response.json({ code: codes.shift(), expiresAt: '2027-01-05T12:00:00.000Z' }));
  await act(async () => $('wrong-age-mail')?.click());
  await act(async () => $('report-copy-text')?.click());
  expect($('report-copy-text')?.textContent).toBe('Скопійовано');
  await act(async () => $('wrong-age')?.click());
  for (let i = 0; i < 6; i++) await act(async () => Promise.resolve());
  await act(async () => $('wrong-age-mail')?.click());
  expect($('wrong-age-code')?.textContent).toContain('AGE-BBBBBBBB');
  expect($('report-copy-text')?.textContent).toBe('Скопіювати текст');
});
