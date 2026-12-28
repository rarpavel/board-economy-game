// @vitest-environment jsdom
/** A shell that takes the player back from the browser (1.1) offers Google alone and drops the line about its absence. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { AccountApi } from '../net/account.ts';
import { LinkEmail } from './LinkEmail.tsx';

vi.mock('../net/shop.ts', () => ({
  shopConfig: () => Promise.resolve({ logins: ['email', 'google', 'discord'] }),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => vi.restoreAllMocks());

it('the sign-in form of a 1.1 shell has the Google button', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Chrome/146.0.0.0 RollisleApp/1.1');
  const box = document.createElement('div');
  const root = createRoot(box);
  await act(async () => {
    root.render(
      <I18nProvider locale="uk">
        <LinkEmail
          api={{} as AccountApi}
          mode="signIn"
          onLinked={() => undefined}
          onCancel={() => undefined}
        />
      </I18nProvider>,
    );
    await Promise.resolve();
  });
  expect(box.querySelector('[data-testid="social-google"]')).not.toBeNull();
  expect(box.querySelector('[data-testid="social-discord"]')).toBeNull();
  expect(box.querySelector('[data-testid="link-app-google"]')).toBeNull();
  act(() => root.unmount());
});
