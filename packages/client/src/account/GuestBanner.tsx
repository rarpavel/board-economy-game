/**
 * Hub banner «Ти гість · Прив'язати вхід» (UX v2 §3, §4.3 item 2, spec §12 D31): only for a guest, at most once per
 * 3 days on this device. A tap opens «Профіль», where the «Акаунт» block links the login.
 */
import { useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { deviceStorage } from '../app/storage.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { AccountApi } from '../net/account.ts';
import { Button } from '../ui/index.ts';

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
  /** Injected in tests. */
  readonly api?: AccountApi;
  readonly now?: () => number;
}

export function GuestBanner({ onOpen, api, now = Date.now }: GuestBannerProps) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);

  useEffect(() => {
    const store = deviceStorage();
    if (!guestBannerDue(store, now())) return;
    let live = true;
    // A device without a token has no guest yet (the first room makes it): nothing to link.
    void (api ?? new AccountApi(ENDPOINT, TOKENS)).isGuest().then((guest) => {
      if (!live || guest !== true) return;
      store.setItem(GUEST_BANNER_KEY, String(now()));
      setShow(true);
    });
    return () => {
      live = false;
    };
  }, [api, now]);

  if (!show) return null;
  return (
    <p className="rl-banner hint" role="status">
      <Button variant="text" data-testid="guest-banner" onClick={onOpen}>
        {t('ui.account.guestBanner')}
      </Button>
    </p>
  );
}
