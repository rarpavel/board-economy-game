/**
 * Hub banner «Ти гість · Прив'язати вхід» (UX v2 §3, §4.3 item 2, spec §12 D31): only for a guest, at most once per
 * 3 days on this device. A tap opens «Профіль», where the «Акаунт» block links the login. A nudge: never for 13–17
 * (spec 121 decision 6, `policy.nudges`); the «Акаунт» block in «Профіль» stays.
 */
import { useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { deviceStorage } from '../app/storage.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { AccountApi } from '../net/account.ts';
import { loadPolicy, type PlayerPolicy } from '../net/me.ts';
import { Button, Icon } from '../ui/index.ts';
import './account.css';

export const GUEST_BANNER_KEY = 'rl.guestBannerAt';
export const GUEST_BANNER_EVERY_MS = 3 * 24 * 60 * 60_000;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Not shown within 3 days of the last time; a broken value counts as never shown. */
export function guestBannerDue(store: Store, now: number): boolean {
  const last = Number(store.getItem(GUEST_BANNER_KEY));
  return !Number.isFinite(last) || last <= 0 || now - last >= GUEST_BANNER_EVERY_MS;
}

export interface GuestBannerProps {
  readonly onOpen: () => void;
  /** Scenario audit r1 L-4: a desktop panel covers the hub (inert there): hidden, but the banner stays due. */
  readonly covered?: boolean;
  /** Injected in tests. */
  readonly api?: AccountApi;
  readonly now?: () => number;
  readonly policy?: () => Promise<PlayerPolicy | null>;
}

const serverPolicy = (): Promise<PlayerPolicy | null> => loadPolicy(ENDPOINT, TOKENS);

export function GuestBanner({
  onOpen,
  covered = false,
  api,
  now = Date.now,
  policy = serverPolicy,
}: GuestBannerProps) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);

  useEffect(() => {
    const store = deviceStorage();
    if (!guestBannerDue(store, now())) return;
    let live = true;
    // A device without a token has no guest yet (the first room makes it): nothing to link.
    void Promise.all([(api ?? new AccountApi(ENDPOINT, TOKENS)).isGuest(), policy()]).then(
      ([guest, p]) => {
        if (!live || guest !== true || p?.nudges === false) return;
        store.setItem(GUEST_BANNER_KEY, String(now()));
        setShow(true);
      },
    );
    return () => {
      live = false;
    };
  }, [api, now, policy]);

  if (!show || covered) return null;
  return (
    <p className="rl-guest-banner" role="status">
      <Button data-testid="guest-banner" onClick={onOpen}>
        <Icon name="user" />
        {t('ui.account.guestBanner')}
      </Button>
    </p>
  );
}
