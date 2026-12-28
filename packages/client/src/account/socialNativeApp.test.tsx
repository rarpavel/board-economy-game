// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { AccountApi } from '../net/account.ts';
import { LinkEmail } from './LinkEmail.tsx';
import { useSocialProviders } from './SocialButtons.tsx';

vi.mock('../net/shop.ts', () => ({
  shopConfig: () => Promise.resolve({ logins: ['email', 'google'] }),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Providers() {
  return <p>{useSocialProviders().join(',')}</p>;
}

async function shown(userAgent: string): Promise<string> {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  const box = document.createElement('div');
  const root = createRoot(box);
  await act(async () => {
    root.render(<Providers />);
    await Promise.resolve();
  });
  const text = box.textContent;
  act(() => root.unmount());
  return text;
}

afterEach(() => vi.restoreAllMocks());

it('offers Google in a browser and not in the app shells (ADR 0010)', async () => {
  expect(await shown('Mozilla/5.0 Chrome/146.0.0.0 Safari/537.36')).toBe('google');
  expect(await shown('Mozilla/5.0 Chrome/146.0.0.0 Safari/537.36 RollisleApp/1')).toBe('');
});

it('the sign-in form of a shell says how a Google player gets in (З515)', () => {
  const line = (userAgent: string, mode: 'link' | 'signIn'): boolean => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
    const box = document.createElement('div');
    const root = createRoot(box);
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <LinkEmail
            api={{} as AccountApi}
            mode={mode}
            providers={[]}
            onLinked={() => undefined}
            onCancel={() => undefined}
          />
        </I18nProvider>,
      ),
    );
    const found = box.querySelector('[data-testid="link-app-google"]') !== null;
    act(() => root.unmount());
    return found;
  };
  expect(line('Chrome/146.0.0.0 RollisleApp/1', 'signIn')).toBe(true);
  expect(line('Chrome/146.0.0.0 RollisleApp/1', 'link')).toBe(false);
  expect(line('Chrome/146.0.0.0', 'signIn')).toBe(false);
});
