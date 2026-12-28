/**
 * «Увійти через Google / Apple / Discord» (issue 109 decision 7, UX v2 §4.3 «Прив'язка входу»): one button per provider
 * this server offers (`/api/config` → `logins`). The tap runs the provider flow (net/social.ts) at once, before any
 * `await`, so the browser allows its popup.
 */
import { useEffect, useState } from 'react';
import { ENDPOINT } from '../app/endpoint.ts';
import { hasAppSignIn, isNativeApp } from '../app/nativeApp.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { MessageKey } from '../i18n/i18n.ts';
import type { AccountApi, SocialIntent, SocialProvider, SocialResult } from '../net/account.ts';
import { shopConfig } from '../net/shop.ts';
import { PROVIDER_NAMES, runSocial } from '../net/social.ts';
import { Button } from '../ui/index.ts';
import './account.css';

export type RunSocial = (
  api: AccountApi,
  endpoint: string,
  provider: SocialProvider,
  intent: SocialIntent,
) => Promise<SocialResult>;

/**
 * The providers this server offers, in its order; `given` (tests) skips the request. In the app shells only
 * Google, and only where the shell takes the player back from the system browser (app/nativeApp.ts).
 */
export function useSocialProviders(given?: readonly SocialProvider[]): readonly SocialProvider[] {
  const [providers, setProviders] = useState<readonly SocialProvider[]>(given ?? []);
  useEffect(() => {
    if (given !== undefined) return;
    const app = isNativeApp(navigator.userAgent);
    if (app && !hasAppSignIn(navigator.userAgent)) return;
    let live = true;
    void shopConfig(ENDPOINT).then((c) => {
      if (live)
        setProviders(
          c.logins.filter((l): l is SocialProvider => (app ? l === 'google' : l !== 'email')),
        );
    });
    return () => {
      live = false;
    };
  }, [given]);
  return given ?? providers;
}

/** The line a result leaves on the screen (null: nothing to say, or the caller moves on). */
export function socialLine(r: SocialResult): MessageKey | null {
  switch (r) {
    case 'noAccount':
      return 'ui.account.noAccount';
    case 'otherAccount':
      return 'ui.account.otherAccount';
    case 'inMatch':
      return 'ui.account.inMatch';
    case 'failed':
      return 'ui.account.providerFailed';
    default:
      return null;
  }
}

export interface SocialButtonsProps {
  readonly api: AccountApi;
  readonly providers: readonly SocialProvider[];
  readonly intent: SocialIntent;
  readonly disabled?: boolean;
  readonly onStart: () => void;
  readonly onResult: (result: SocialResult, provider: SocialProvider) => void;
  /** Injected in tests. */
  readonly run?: RunSocial;
}

export function SocialButtons({
  api,
  providers,
  intent,
  disabled = false,
  onStart,
  onResult,
  run = runSocial,
}: SocialButtonsProps) {
  const { t } = useI18n();
  if (providers.length === 0) return null;
  return (
    <div className="social-logins rl-socials" data-testid="social-logins">
      {providers.map((p) => (
        <Button
          key={p}
          disabled={disabled}
          data-testid={`social-${p}`}
          onClick={() => {
            onStart();
            void run(api, ENDPOINT, p, intent).then((r) => onResult(r, p));
          }}
        >
          {t('ui.account.withProvider', { provider: PROVIDER_NAMES[p] })}
        </Button>
      ))}
    </div>
  );
}
