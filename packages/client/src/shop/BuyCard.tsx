/**
 * UX v2 §5 step 3: our confirmation card before the provider's page (issue 237, spec 129 decisions 5, 6). Name, price
 * with tax, «Предмет працює всюди…», the 14-day waiver, «Оплатити» only after it, «Оплатити» and «Скасувати» the same size
 * («Скасувати» in the quiet style). «Скіни» shows it over the screen (re-audit H10). A messenger's in-app browser gets «Відкрити в браузері» instead
 * of paying (D131). The checkout id is kept for the page the provider sends the buyer back to.
 */
import { useEffect, useState } from 'react';
import { LinkEmail } from '../account/LinkEmail.tsx';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { isNativeApp } from '../app/nativeApp.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { AccountApi } from '../net/account.ts';
import { checkoutUrl, geoCountry, type PurchaseStart, type ShopApi } from '../net/shop.ts';
import { externalBrowserUrl, isInAppBrowser } from '../onboarding/webview.ts';
import { Button, ContextButton } from '../ui/index.ts';
import { DecisionCard } from '../ui/hud/index.ts';
import { Icon } from '../ui/icon/index.ts';
import { Checkbox } from '../ui/forms/index.ts';

export interface BuyCardProps {
  readonly api: ShopApi;
  readonly itemId: string;
  readonly name: string;
  readonly price: string;
  /** The buyer's country from `/geo`; undefined = not asked yet. Injected in tests. */
  readonly country?: string | null;
  /** From the prices answer (EU27 + GB, or an unknown country); true when unknown, which errs on the buyer's side. */
  readonly waiverRequired?: boolean;
  readonly onClose: () => void;
  /** 409 `owned`: the list reloads and shows «Уже твоє». */
  readonly onOwned: () => void;
  /** 403 `not_allowed` (13–17, spec 129 decision 8): the item stays without «Купити», no message. */
  readonly onNotAllowed: () => void;
  /** Leaves for the provider's page; injected in tests. */
  readonly go?: (url: string) => void;
  /** UX v2 §5 step 2: a guest links a login here, then comes back to this card. Injected in tests. */
  readonly account?: AccountApi;
}

type Note = 'needsAccount' | 'linked' | 'offline' | null;

export function BuyCard({
  api,
  itemId,
  name,
  price,
  country: given,
  waiverRequired = true,
  onClose,
  onOwned,
  onNotAllowed,
  go = (url) => location.assign(url),
  account,
}: BuyCardProps) {
  const { t, locale } = useI18n();
  const [country, setCountry] = useState<string | null | undefined>(given);
  const [accepted, setAccepted] = useState(false);
  // A 422 asks for the waiver even where the prices said no (the country changed between the two answers).
  const [ask, setAsk] = useState(waiverRequired);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  /** Compat audit r3 L3 (З333): where no intent opens the browser (iPhone), the link is copied as on onboarding. */
  const [copied, setCopied] = useState<boolean | null>(null);
  // ADR 0010: the trial app shells take no payment either; stores have their own billing rules.
  const inApp = isInAppBrowser(navigator.userAgent) || isNativeApp(navigator.userAgent);
  const [accountApi] = useState(() => account ?? new AccountApi(ENDPOINT, TOKENS));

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
    const result: PurchaseStart = await api.purchase(itemId, ask && accepted, country, locale);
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
        setAsk(true);
        setAccepted(false);
        return;
      default:
        setNote('offline');
    }
  };

  const open = externalBrowserUrl(navigator.userAgent, location.href);

  return (
    <DecisionCard
      testId="buy-card"
      tone="honey"
      icon={<Icon name="palette" />}
      label={name}
      title={name}
    >
      <p className="meta">{price}</p>
      <p className="meta">{t('ui.shop.everywhere')}</p>
      {note === 'needsAccount' ? (
        <>
          <p role="status" data-testid="buy-needs-account">
            {t('ui.shop.needsAccount')}
          </p>
          {/* After the link the card is back as it was, waiver included; «Оплатити» is pressed again. */}
          <LinkEmail api={accountApi} onLinked={() => setNote('linked')} onCancel={onClose} />
        </>
      ) : inApp ? (
        <div className="card-actions">
          <ContextButton
            onClick={() => {
              if (open !== null) return go(open);
              const write = navigator.clipboard?.writeText(location.href);
              if (write === undefined) setCopied(false);
              else
                void write.then(
                  () => setCopied(true),
                  () => setCopied(false),
                );
            }}
          >
            {t('onb.webview.open')}
          </ContextButton>
          {copied !== null && (
            <p role="status" data-testid="buy-copied">
              {copied ? t('onb.webview.copied') : location.href}
            </p>
          )}
        </div>
      ) : (
        <>
          {/* Decision 5: the list of EU states + GB lives on the server, which says whether to ask. */}
          {ask && (
            // Re-audit H10: the kit's checkbox (a 26 px box, the row is the hit area), not the system one.
            <Checkbox
              testId="buy-waiver-row"
              inputTestId="buy-waiver"
              checked={accepted}
              onChange={setAccepted}
              label={t('ui.shop.waiver')}
            />
          )}
          {note === 'offline' && <p role="alert">{t('ui.hub.noConnection')}</p>}
          {note === 'linked' && (
            <p role="status" data-testid="buy-linked">
              {t('ui.account.linked')}
            </p>
          )}
        </>
      )}
      {note !== 'needsAccount' && (
        <div className="card-actions buy-actions">
          {!inApp && (
            <ContextButton
              busy={busy}
              disabled={busy || country === undefined || (ask && !accepted)}
              onClick={() => void pay()}
              data-testid="buy-pay"
            >
              {t('ui.shop.pay')}
            </ContextButton>
          )}
          {/* Same size as «Оплатити» (decision 6), but the quiet style: before the waiver it must not look like the
              one live choice (re-audit H10). */}
          <Button onClick={onClose} data-testid="buy-cancel">
            {t('ui.shop.cancel')}
          </Button>
        </div>
      )}
    </DecisionCard>
  );
}
