/**
 * «Скіни» from the hub (UX v2 §4.2, §5; issues 119, 237): tabs «Поле | Фішки | Кубики», each item with its state
 * button. Fishki and dice are chosen here (D182); a board skin is chosen for the player's
 * rooms («Для твоїх кімнат»). With the shop on, an item for sale
 * shows «Купити · ціна» (price with tax from the provider) and opens the confirmation card; with it off, «Хочу цей
 * скін» records demand (D71). Purchases live only here and on the host's showcase, never in a match.
 * A field the player does not have, and the client can draw, also offers «Спробувати з ботами» (D76, D208): one solo
 * match with bots on it, with a single-use trial token from the server (3 a day per skin).
 * In a build for an app store (З850) items for sale are not listed at all; what was bought elsewhere is.
 * UI redesign S8 (mockup «Скіни»): a grid of tiles, each with a preview (shop/SkinPreview.tsx), the name and the state
 * button; the chosen item has a honey outline.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { COSMETICS, type CosmeticItem } from '@rollisle/skins';
import { analytics } from '../analytics/instance.ts';
import { ENDPOINT, TOKENS, hubToken } from '../app/endpoint.ts';
import { isStoreApp } from '../app/nativeApp.ts';
import { deviceStorage } from '../app/storage.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { equipItem, loadWardrobe } from '../net/appearance.ts';
import {
  formatPrice,
  geoCountry,
  shopConfig,
  ShopApi,
  type Price,
  type ShopOffer,
  type SkinTrial,
} from '../net/shop.ts';
import { RandomFieldArt } from '../skin/FieldPicker.tsx';
import {
  drawable,
  drawRandomField,
  forgetUnowned,
  roomSkinPref,
  setRoomSkinPref,
  useRandomField,
} from '../skin/roomSkin.ts';
import { BuyCard } from '../shop/BuyCard.tsx';
import { itemName } from '../shop/itemName.ts';
import { clearPending, pendingCheckout } from '../shop/pendingCheckout.ts';
import { takeBuyCancelled, takeRetryBuy } from '../shop/retryBuy.ts';
import { SkinPreview } from '../shop/SkinPreview.tsx';
import {
  boughtItem,
  SKIN_TABS,
  withOffer,
  withoutSales,
  skinRows,
  type ShopView,
  type SkinRow,
  type SkinTab,
} from '../shop/skinRows.ts';
import { Banner, Button, Icon, Tabs, TopBar, tabId } from '../ui/index.ts';
import { ToastStack, useToastQueue } from '../ui/overlay/index.ts';
import './skins.css';

const TOAST_MS = 4_000;
const FOR_SALE = COSMETICS.some((i) => i.price !== undefined);

/** How often «Скіни» asks about a payment still in progress (g6 H2-M2). */
const PENDING_POLL_MS = 10_000;

/** Refunds the player already acknowledged on this device (scenario audit g6 H2-H1). */
export const REFUND_SEEN_KEY = 'rl.refundSeen';
const seenRefunds = (): string[] => {
  try {
    const v: unknown = JSON.parse(deviceStorage().getItem(REFUND_SEEN_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

export interface SkinsProps {
  readonly onBack: () => void;
  readonly fetchFn?: typeof fetch;
  /** «Спробувати з ботами»: starts a solo match with bots on the trial skin; absent = no trials here. */
  readonly onTry?: (trial: SkinTrial) => void;
  /** Packs this client draws, by skin id (tests); the bundled packs by default. */
  readonly packs?: Readonly<Record<string, string>>;
}

export function Skins({ onBack, fetchFn = fetch, onTry, packs }: SkinsProps) {
  const { t, locale } = useI18n();
  const tabsId = useId();
  const [tab, setTab] = useState<SkinTab>('skin');
  const [view, setView] = useState<ShopView | null | 'loading'>('loading');
  const [api, setApi] = useState<ShopApi | null>(null);
  const [buying, setBuying] = useState<{ row: SkinRow; price: Price } | null>(null);
  /** Spec 129 decision 8: 13–17 see items for sale without «Купити» (`GET /api/me`, or a 403 `not_allowed`). */
  const [buyAllowed, setBuyAllowed] = useState(true);
  // Re-audit r3 u5 M5: the shop's news use the one toast stack of the kit (the match's), one at a time.
  const toasts = useToastQueue(1);
  const [toastKey, setToastKey] = useState<MessageKey | null>(null);
  const pushToast = toasts.push;
  const setToast = useCallback(
    (key: MessageKey): void => {
      setToastKey(key);
      pushToast(t(key), { duration: TOAST_MS });
    },
    [pushToast, t],
  );
  const [busy, setBusy] = useState(false);
  const [sale, setSale] = useState<{
    catalogue: readonly CosmeticItem[];
    offer: ShopOffer | null;
    country: string | null;
  }>({ catalogue: COSMETICS, offer: null, country: null });
  const buyLayer = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  // The card takes focus when it opens; on close focus goes back to «Купити».
  useEffect(() => {
    if (buying === null) {
      if (opener.current?.isConnected) opener.current.focus();
      opener.current = null;
      return;
    }
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    buyLayer.current?.querySelector<HTMLElement>('input, button:not([disabled])')?.focus();
  }, [buying]);
  /** UX v2 §4.2: the field of the player's rooms, sent to every room they host (skin/roomSkin.ts). */
  const [roomSkin, setRoomSkin] = useState(roomSkinPref);
  /** Spec §25 З740: «Випадкове» is on, so no field of the list is the chosen one. */
  const randomField = useRandomField();
  /** g6 H2-H1: refunded purchases not yet acknowledged; the item went away because the money went back. */
  const [refunded, setRefunded] = useState<readonly string[]>([]);
  /** g6 H2-M1/M2: a payment left «обробляється» on this device. */
  const [pending, setPending] = useState(() => pendingCheckout(Date.now()));

  const load = useCallback(async (): Promise<void> => {
    const token = await hubToken(fetchFn);
    if (token === null) return setView(null);
    const shop = new ShopApi(ENDPOINT, TOKENS, fetchFn);
    const [wardrobe, config] = await Promise.all([
      loadWardrobe(ENDPOINT, token, fetchFn),
      shopConfig(ENDPOINT, fetchFn),
    ]);
    if (wardrobe === null) return setView(null);
    const enabled = config.shopEnabled;
    // Shop on: the server's prices and items for sale. Shop off: «Ти вже хочеш», when the catalogue sells anything.
    const country = enabled ? await geoCountry() : null;
    const [items, offer, allowed] = await Promise.all([
      FOR_SALE && !enabled ? shop.items() : Promise.resolve(null),
      enabled ? shop.prices(country, locale) : Promise.resolve(null),
      enabled ? shop.purchaseAllowed() : Promise.resolve(true),
    ]);
    setApi(shop);
    setBuyAllowed(allowed);
    const seen = seenRefunds();
    setRefunded((wardrobe.refunded ?? []).filter((id) => !seen.includes(id)));
    // A refunded field stops being the field of the player's rooms (UX v2 «Повернення коштів»).
    setRoomSkin(forgetUnowned(wardrobe.owned, undefined, undefined, packs));
    const catalogue = withOffer(COSMETICS, offer?.items ?? null);
    setSale({
      catalogue: isStoreApp(navigator.userAgent)
        ? withoutSales(catalogue, wardrobe.owned)
        : catalogue,
      offer,
      country,
    });
    setView({
      owned: wardrobe.owned,
      wanted: items?.wanted ?? [],
      worn: wardrobe.appearance,
      shopEnabled: enabled,
      prices: offer?.prices ?? null,
    });
  }, [fetchFn, locale, packs]);

  useEffect(() => {
    void load();
  }, [load]);

  // Scenario audit r5 g6 L-3: back from a payment page closed without paying; said once, until «Зрозуміло».
  const [cancelled, setCancelled] = useState(takeBuyCancelled);
  // Scenario audit r2 group 6 L7: «Спробувати ще» after a failed payment reopens that item's buy card, once.
  const retried = useRef(false);
  useEffect(() => {
    if (retried.current || view === null || view === 'loading' || sale === null) return;
    retried.current = true;
    const id = takeRetryBuy();
    if (id === null || !buyAllowed) return;
    for (const t of SKIN_TABS) {
      const row = skinRows(t, view, sale.catalogue).find((r) => r.item.id === id);
      if (row?.state.kind !== 'buy') continue;
      setTab(t);
      setBuying({ row, price: row.state.price });
      return;
    }
  }, [view, sale, buyAllowed]);

  // g6 H2-M2: ask until the pending payment settles, then show the item as bought (or «Купити» again).
  useEffect(() => {
    if (pending === null || api === null) return;
    let live = true;
    const timer = window.setInterval(() => {
      void api.checkout(pending.checkoutId).then((c) => {
        if (!live || c === null || c.status === 'open') return;
        clearPending(pending.checkoutId);
        setPending(null);
        void load();
      });
    }, PENDING_POLL_MS);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [pending, api, load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      // Esc closes the confirmation card first, then the screen.
      if (buying !== null) setBuying(null);
      else onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack, buying]);

  const name = (row: SkinRow): string => itemName(t, locale, row.item);

  /** The tile's highlight: the worn pawn set or dice, or the field of the player's rooms. */
  const selected = (row: SkinRow): boolean =>
    row.state.kind === 'chosen' ||
    (row.state.kind === 'unlocked' && !randomField && row.item.id === roomSkin);

  const choose = async (row: SkinRow): Promise<void> => {
    const token = await TOKENS.get();
    if (token === null || busy || view === null || view === 'loading') return;
    if (row.item.class !== 'pawnSet' && row.item.class !== 'diceMaterial') return;
    setBusy(true);
    const result = await equipItem(ENDPOINT, token, row.item.class, row.item.id, fetchFn);
    setBusy(false);
    if (result.ok) setView({ ...view, worn: result.appearance });
  };

  const want = async (row: SkinRow): Promise<void> => {
    if (api === null || busy || view === null || view === 'loading') return;
    setBusy(true);
    const ok = await api.want(row.item.id);
    setBusy(false);
    if (!ok) return;
    setView({ ...view, wanted: [...view.wanted, row.item.id] });
    setToast('ui.skins.wantToast');
  };

  const tryIt = async (row: SkinRow): Promise<void> => {
    if (api === null || busy || onTry === undefined) return;
    setBusy(true);
    const trial = await api.trial(row.item.id);
    // Started: stays busy until the hub leaves this screen, so a second tap spends no second try.
    if (typeof trial === 'object' && trial !== null) {
      analytics().track('showcase_try', { skin_id: row.item.id });
      return onTry(trial);
    }
    setBusy(false);
    if (trial === 'limit') return setToast('ui.skins.tryLimit');
    // Bought elsewhere since the list loaded: the row turns into «Обрати».
    if (trial === 'owned') return void load();
    setToast('ui.hub.noConnection');
  };

  /** A field this player does not have yet; only one the board can draw is worth a match. */
  const tryButton = (row: SkinRow) => {
    const k = row.state.kind;
    if (onTry === undefined || row.item.class !== 'skin' || !drawable(row.item.id, packs))
      return null;
    if (k !== 'buy' && k !== 'noPrice' && k !== 'want' && k !== 'wanted') return null;
    return (
      <button
        type="button"
        data-testid="skin-try"
        className="skin-card-try"
        aria-disabled={busy}
        onClick={() => void tryIt(row)}
      >
        {t('ui.skins.try')}
      </button>
    );
  };

  const button = (row: SkinRow) => {
    const s = row.state;
    switch (s.kind) {
      case 'chosen':
        return (
          <button type="button" aria-disabled="true">
            <Icon name="check" size={18} />
            {t('ui.appearance.chosen')}
          </button>
        );
      case 'choose':
        return (
          <button type="button" aria-disabled={busy} onClick={() => void choose(row)}>
            {t('ui.appearance.choose')}
          </button>
        );
      case 'unlocked':
        if (!randomField && row.item.id === roomSkin)
          return (
            <button type="button" aria-disabled="true" data-testid="skin-for-rooms">
              {/* The text mark stays: roomSkin.test.tsx reads «✓ Для твоїх кімнат». */}
              <span aria-hidden="true">✓ </span>
              {t('ui.skins.forRooms')}
            </button>
          );
        if (drawable(row.item.id, packs))
          return (
            <button
              type="button"
              data-testid="skin-pick"
              onClick={() => {
                setRoomSkinPref(row.item.id);
                setRoomSkin(row.item.id);
              }}
            >
              {t('ui.appearance.choose')}
            </button>
          );
        return (
          <span className="skin-card-note">
            {t(row.bought ? 'ui.skins.owned' : 'ui.skins.unlocked')}
          </span>
        );
      case 'level':
        return (
          <button
            type="button"
            aria-disabled="true"
            aria-label={t('ui.appearance.levelA11y', { n: s.level })}
          >
            <Icon name="lock" size={18} />
            {t('ui.appearance.level', { n: s.level })}
          </button>
        );
      case 'achievement':
        return (
          <button type="button" aria-disabled="true">
            <Icon name="lock" size={18} />
            {t('ui.appearance.achievement')}
          </button>
        );
      case 'buy': {
        if (!buyAllowed)
          return (
            // Scenario audit r2 group 5 M4: a 13–17 player is told that the item is not for sale to them, not a half-loaded card (no age: D320, issue 123).
            <span className="skin-card-note" data-testid="skin-cant-buy">
              {t('ui.skins.cantBuy')}
            </span>
          );
        if (pending?.itemId === row.item.id)
          return (
            <Button variant="primary" disabled data-testid="skin-paying">
              {t('ui.skins.paying')}
            </Button>
          );
        const price = formatPrice(locale, s.price);
        return (
          <Button
            variant="primary"
            data-testid="skin-buy"
            aria-label={t('ui.skins.buyA11y', { name: name(row), price })}
            onClick={() => {
              // texts-v1 §10 `store_view`: the buy card opened.
              if (row.item.price !== undefined)
                analytics().track('store_view', {
                  sku: row.item.id,
                  store: 'web',
                  price_tier: row.item.price.tier,
                });
              setBuying({ row, price: s.price });
            }}
          >
            {t('ui.skins.buy', { price })}
          </Button>
        );
      }
      case 'noPrice':
        if (!buyAllowed)
          return (
            // Scenario audit r2 group 5 M4, as above.
            <span className="skin-card-note" data-testid="skin-cant-buy">
              {t('ui.skins.cantBuy')}
            </span>
          );
        return (
          <span className="skin-card-note" data-testid="skin-no-price">
            {t('ui.hub.noConnection')}
          </span>
        );
      case 'want':
        return (
          <button
            type="button"
            data-testid="skin-want"
            aria-disabled={busy}
            onClick={() => void want(row)}
          >
            {t('ui.skins.want')}
          </button>
        );
      case 'wanted':
        return (
          <button type="button" aria-disabled="true" data-testid="skin-wanted">
            {t('ui.skins.wanted')}
          </button>
        );
    }
  };

  const tabs = SKIN_TABS.map((id) => ({ id, label: t(`ui.skins.tab.${id}` as MessageKey) }));

  return (
    <main className="screen skins" data-testid="skins">
      {/* Inert with the list while the purchase card is open (no «Назад» behind the scrim). */}
      <div className="skins-head" {...(buying !== null ? { inert: true } : {})}>
        <TopBar
          title={t('ui.skins.title')}
          onBack={onBack}
          backLabel={t('ui.room.back')}
          backIcon={<Icon name="back" />}
        />
      </div>
      {view === 'loading' && <p role="status" className="meta" />}
      {view === null && (
        <Banner tone="hint" role="alert" testId="skins-offline">
          {t('ui.hub.noConnection')}
        </Banner>
      )}
      {view !== null && view !== 'loading' && (
        <div className="skins-body" {...(buying !== null ? { inert: true } : {})}>
          {cancelled && (
            <Banner tone="hint" role="status" testId="skins-cancelled" className="skins-refunded">
              <span>{t('ui.shop.cancelledBack')}</span>
              <Button variant="text" onClick={() => setCancelled(false)}>
                {t('ui.shop.slowOk')}
              </Button>
            </Banner>
          )}
          {refunded.map((id) => {
            const item = boughtItem(id);
            return (
              <Banner key={id} tone="warn" testId="skins-refunded" className="skins-refunded">
                <span>
                  {t('ui.skins.refunded', {
                    name: item === undefined ? id : itemName(t, locale, item),
                  })}
                </span>
                <Button
                  variant="text"
                  data-testid="skins-refunded-ok"
                  onClick={() => {
                    deviceStorage().setItem(
                      REFUND_SEEN_KEY,
                      JSON.stringify([...seenRefunds(), id]),
                    );
                    setRefunded((r) => r.filter((x) => x !== id));
                  }}
                >
                  {t('ui.shop.slowOk')}
                </Button>
              </Banner>
            );
          })}
          <Tabs
            label={t('ui.skins.title')}
            items={tabs}
            value={tab}
            onChange={setTab}
            idPrefix={tabsId}
            controls={`${tabsId}-panel`}
          />
          <div
            role="tabpanel"
            id={`${tabsId}-panel`}
            aria-labelledby={tabId(tabsId, tab)}
            className="skins-panel"
          >
            <ul className="skin-grid" data-testid="skins-list">
              {skinRows(tab, view, sale.catalogue).map((row) => (
                <li
                  key={row.item.id}
                  className="skin-card"
                  data-state={row.state.kind}
                  data-item={row.item.id}
                  data-selected={selected(row) || undefined}
                  data-locked={
                    row.state.kind === 'level' || row.state.kind === 'achievement' || undefined
                  }
                >
                  <div className="skin-card-art">
                    <SkinPreview item={row.item} />
                    {selected(row) && (
                      <span className="skin-card-mark" aria-hidden="true">
                        <Icon name="check" size={16} />
                      </span>
                    )}
                  </div>
                  <div className="skin-card-body">
                    <b className="skin-card-name">{name(row)}</b>
                    {button(row)}
                    {tryButton(row)}
                  </div>
                </li>
              ))}
              {tab === 'skin' && (
                <li
                  className="skin-card"
                  data-testid="skin-random"
                  data-selected={randomField || undefined}
                >
                  <div className="skin-card-art">
                    <RandomFieldArt />
                    {randomField && (
                      <span className="skin-card-mark" aria-hidden="true">
                        <Icon name="check" size={16} />
                      </span>
                    )}
                  </div>
                  <div className="skin-card-body">
                    <b className="skin-card-name">{t('ui.field.random')}</b>
                    <Button
                      aria-disabled={randomField}
                      onClick={() => {
                        if (!randomField) setRoomSkin(drawRandomField());
                      }}
                    >
                      {randomField && <span aria-hidden="true">✓ </span>}
                      {t(randomField ? 'ui.skins.forRooms' : 'ui.appearance.choose')}
                    </Button>
                  </div>
                </li>
              )}
            </ul>
          </div>
        </div>
      )}
      {buying !== null && api !== null && (
        // Re-audit H10: over the screen above a scrim, not under the grid (it fell under the tab bar on a phone).
        <div
          className="buy-layer"
          ref={buyLayer}
          role="dialog"
          aria-modal="true"
          aria-label={name(buying.row)}
        >
          <div
            className="rl-scrim"
            aria-hidden="true"
            data-testid="buy-scrim"
            onClick={() => setBuying(null)}
          />
          <BuyCard
            api={api}
            itemId={buying.row.item.id}
            name={name(buying.row)}
            price={formatPrice(locale, buying.price)}
            country={sale.country}
            waiverRequired={sale.offer?.waiverRequired ?? true}
            onClose={() => setBuying(null)}
            onOwned={() => {
              setBuying(null);
              void load();
            }}
            onNotAllowed={() => {
              setBuyAllowed(false);
              setBuying(null);
            }}
          />
        </div>
      )}
      <ToastStack
        toasts={toasts.toasts}
        onDismiss={toasts.dismiss}
        label={t('ui.skins.title')}
        newestTestId={toastKey === 'ui.skins.wantToast' ? 'want-toast' : 'skins-toast'}
      />
    </main>
  );
}
