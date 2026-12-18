/**
 * «Скіни» from the hub (UX v2 §4.2, §5; issues 119, 237): tabs «Поле | Фішки | Кубики», each item with its state
 * button. Fishki and dice are chosen here (D182); a board skin is chosen for the player's
 * rooms («Для твоїх кімнат»). With the shop on, an item for sale
 * shows «Купити · ціна» (price with tax from the provider) and opens the confirmation card; with it off, «Хочу цей
 * скін» records demand (D71). Purchases live only here and on the host's showcase, never in a match.
 */
import { useCallback, useEffect, useState } from 'react';
import { COSMETICS, type CosmeticItem } from '@rollisle/skins';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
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
} from '../net/shop.ts';
import { skinName } from '../og/og.ts';
import { drawable, roomSkinPref, setRoomSkinPref } from '../skin/roomSkin.ts';
import { BuyCard } from '../shop/BuyCard.tsx';
import {
  SKIN_TABS,
  withOffer,
  skinRows,
  type ShopView,
  type SkinRow,
  type SkinTab,
} from '../shop/skinRows.ts';
import { Button, Toast } from '../ui/index.ts';

const TOAST_MS = 4_000;
const FOR_SALE = COSMETICS.some((i) => i.price !== undefined);

export interface SkinsProps {
  readonly onBack: () => void;
  readonly fetchFn?: typeof fetch;
}

export function Skins({ onBack, fetchFn = fetch }: SkinsProps) {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<SkinTab>('skin');
  const [view, setView] = useState<ShopView | null | 'loading'>('loading');
  const [api, setApi] = useState<ShopApi | null>(null);
  const [buying, setBuying] = useState<{ row: SkinRow; price: Price } | null>(null);
  const [blocked, setBlocked] = useState<ReadonlySet<string>>(new Set());
  const [toast, setToast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sale, setSale] = useState<{
    catalogue: readonly CosmeticItem[];
    offer: ShopOffer | null;
    country: string | null;
  }>({ catalogue: COSMETICS, offer: null, country: null });
  /** UX v2 §4.2: the field of the player's rooms, sent to every room they host (skin/roomSkin.ts). */
  const [roomSkin, setRoomSkin] = useState(roomSkinPref);

  const load = useCallback(async (): Promise<void> => {
    const token = await TOKENS.get();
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
    const [items, offer] = await Promise.all([
      FOR_SALE && !enabled ? shop.items() : Promise.resolve(null),
      enabled ? shop.prices(country, locale) : Promise.resolve(null),
    ]);
    setApi(shop);
    setSale({ catalogue: withOffer(COSMETICS, offer?.items ?? null), offer, country });
    setView({
      owned: wardrobe.owned,
      wanted: items?.wanted ?? [],
      worn: wardrobe.appearance,
      shopEnabled: enabled,
      prices: offer?.prices ?? null,
    });
  }, [fetchFn, locale]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(false), TOAST_MS);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && buying === null) onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack, buying]);

  const name = (row: SkinRow): string =>
    row.item.name?.[locale] ?? (row.item.class === 'skin' ? skinName(t, row.item.id) : row.item.id);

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
    setToast(true);
  };

  const button = (row: SkinRow) => {
    const s = row.state;
    switch (s.kind) {
      case 'chosen':
        return (
          <button type="button" aria-disabled="true">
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
        if (row.item.id === roomSkin)
          return (
            <button type="button" aria-disabled="true" data-testid="skin-for-rooms">
              <span aria-hidden="true">✓ </span>
              {t('ui.skins.forRooms')}
            </button>
          );
        if (drawable(row.item.id))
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
          <span className="meta">{t(row.bought ? 'ui.skins.owned' : 'ui.skins.unlocked')}</span>
        );
      case 'level':
        return (
          <button
            type="button"
            aria-disabled="true"
            aria-label={t('ui.appearance.levelA11y', { n: s.level })}
          >
            <span aria-hidden="true">🔒 </span>
            {t('ui.appearance.level', { n: s.level })}
          </button>
        );
      case 'achievement':
        return (
          <button type="button" aria-disabled="true">
            <span aria-hidden="true">🔒 </span>
            {t('ui.appearance.achievement')}
          </button>
        );
      case 'buy': {
        if (blocked.has(row.item.id)) return null;
        const price = formatPrice(locale, s.price);
        return (
          <button
            type="button"
            data-testid="skin-buy"
            aria-label={t('ui.skins.buyA11y', { name: name(row), price })}
            onClick={() => setBuying({ row, price: s.price })}
          >
            {t('ui.skins.buy', { price })}
          </button>
        );
      }
      case 'noPrice':
        return (
          <span className="meta" data-testid="skin-no-price">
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

  return (
    <main className="screen skins" data-testid="skins">
      <header className="settings-head">
        <Button variant="text" onClick={onBack}>
          {t('ui.room.back')}
        </Button>
        <h1>{t('ui.skins.title')}</h1>
      </header>
      {view === 'loading' && <p role="status" className="meta" />}
      {view === null && (
        <p role="alert" className="notice" data-testid="skins-offline">
          {t('ui.hub.noConnection')}
        </p>
      )}
      {view !== null && view !== 'loading' && (
        <>
          <div className="rl-sheettabs" role="tablist" aria-label={t('ui.skins.title')}>
            {SKIN_TABS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={id === tab}
                onClick={() => setTab(id)}
              >
                {t(`ui.skins.tab.${id}` as MessageKey)}
              </button>
            ))}
          </div>
          <ul role="tabpanel" className="wardrobe" data-testid="skins-list">
            {skinRows(tab, view, sale.catalogue).map((row) => (
              <li
                key={row.item.id}
                className="rl-row"
                data-state={row.state.kind}
                data-item={row.item.id}
              >
                <span className="grow">{name(row)}</span>
                {button(row)}
              </li>
            ))}
          </ul>
        </>
      )}
      {buying !== null && api !== null && (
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
            setBlocked((s) => new Set(s).add(buying.row.item.id));
            setBuying(null);
          }}
        />
      )}
      {toast && <Toast testId="want-toast">{t('ui.skins.wantToast')}</Toast>}
    </main>
  );
}
