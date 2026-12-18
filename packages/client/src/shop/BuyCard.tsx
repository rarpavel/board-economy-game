/**
 * UX v2 §5 step 3: our confirmation card before the provider's page (issue 237, spec 129 decisions 5, 6). Name, price
 * with tax, «Предмет працює всюди…», the 14-day waiver, «Оплатити» only after it, «Оплатити» and «Скасувати» the same size. A messenger's in-app browser gets «Відкрити в браузері» instead
 * of paying (D131). The checkout id is kept for the page the provider sends the buyer back to.
 */
import { useEffect, useId, useState } from 'react';
import { ENDPOINT } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { checkoutUrl, geoCountry, type PurchaseStart, type ShopApi } from '../net/shop.ts';
import { externalBrowserUrl, isInAppBrowser } from '../onboarding/webview.ts';
import { ContextButton, DecisionCard } from '../ui/index.ts';

export interface BuyCardProps {
  readonly api: ShopApi;
  readonly itemId: string;
  readonly name: string;
  readonly price: string;
  /** The buyer's country from `/geo`; undefined = not asked yet. Injected in tests. */
  readonly country?: string | null;
  readonly onClose: () => void;
  /** 409 `owned`: the list reloads and shows «Уже твоє». */
  readonly onOwned: () => void;
  /** 403 `not_allowed` (13–17, spec 129 decision 8): the item stays without «Купити», no message. */
  readonly onNotAllowed: () => void;
  /** Leaves for the provider's page; injected in tests. */
  readonly go?: (url: string) => void;
}

type Note = 'needsAccount' | 'offline' | null;

export function BuyCard({
  api,
  itemId,
  name,
  price,
  country: given,
  onClose,
  onOwned,
  onNotAllowed,
  go = (url) => location.assign(url),
}: BuyCardProps) {
  const { t, locale } = useI18n();
  const id = useId();
  const [country, setCountry] = useState<string | null | undefined>(given);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const inApp = isInAppBrowser(navigator.userAgent);

  useEffect(() => {
    if (given !== undefined) return;
    let live = true;
    void geoCountry().then((c) => {
      if (live) setCountry(c);
    });
    return () => {
      live = false;
    };
  }, [given]);

  const pay = async (): Promise<void> => {
    if (busy || country === undefined) return;
    setBusy(true);
    setNote(null);
    const result: PurchaseStart = await api.purchase(itemId, accepted, country, locale);
    setBusy(false);
    if ('ok' in result) {
      const url = checkoutUrl(ENDPOINT, result.redirectUrl);
      if (url === null) setNote('offline');
      else go(url);
      return;
    }
    switch (result.refused) {
      case 'needsAccount':
        setNote('needsAccount');
        return;
      case 'owned':
        onOwned();
        return;
      case 'notAllowed':
        onNotAllowed();
        return;
      case 'waiverRequired':
        setAccepted(false);
        return;
      default:
        setNote('offline');
    }
  };

  const open = externalBrowserUrl(navigator.userAgent, location.href);

  return (
    <DecisionCard testId="buy-card" title={name} meta={price}>
      <p className="meta">{t('ui.shop.everywhere')}</p>
      {note === 'needsAccount' ? (
        <p role="status" data-testid="buy-needs-account">
          {t('ui.shop.needsAccount')}
        </p>
      ) : inApp ? (
        <div className="card-actions">
          <ContextButton onClick={() => (open === null ? undefined : go(open))}>
            {t('onb.webview.open')}
          </ContextButton>
        </div>
      ) : (
        <>
          {/* Decision 5: the list of EU states + GB lives on the server, which decides from the country; the card
              asks every web buyer, which errs on the buyer's side (an unknown country is asked too). */}
          <label className="waiver" htmlFor={id}>
            <input
              id={id}
              type="checkbox"
              data-testid="buy-waiver"
              checked={accepted}
              onChange={(e) => setAccepted(e.currentTarget.checked)}
            />{' '}
            {t('ui.shop.waiver')}
          </label>
          {note === 'offline' && <p role="alert">{t('ui.hub.noConnection')}</p>}
        </>
      )}
      <div className="card-actions buy-actions">
        {note !== 'needsAccount' && !inApp && (
          <ContextButton
            busy={busy}
            disabled={busy || country === undefined || !accepted}
            onClick={() => void pay()}
            data-testid="buy-pay"
          >
            {t('ui.shop.pay')}
          </ContextButton>
        )}
        <ContextButton onClick={onClose} data-testid="buy-cancel">
          {t('ui.shop.cancel')}
        </ContextButton>
      </div>
    </DecisionCard>
  );
}
