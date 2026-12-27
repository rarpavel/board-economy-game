/**
 * `/shop/checkout/{checkoutId}`: where the provider sends the buyer back (issue 237, spec 129 decision 6, UX v2 §5
 * steps 5–6). Polls `GET /api/purchases/{id}` until the server-to-server confirmation lands (D72: the item is granted
 * only by the webhook, never here). Spinner after 300 ms; past 30 s «Оплата ще обробляється» and the poll goes on
 * slowly for 5 minutes (the item also shows by itself on the next visit to «Скіни»). Cancelled → back to the item
 * without a message; failed → «Оплата не пройшла. Гроші не списано» with «Спробувати ще».
 * Re-audit H10: paid shows the item (its preview and name) under a top bar back to the hub, and «Обрати зараз» picks it
 * (a field for the player's rooms, a pawn set or dice worn) before going to «Скіни». Round-4 audit u4 M5: an item only
 * the server sells shows as «Скіни» lists it, and the page sits in the hub shell (Home) with the bar at «Скіни».
 */
import { useEffect, useRef, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { CosmeticItem } from '@rollisle/skins';
import { equipItem } from '../net/appearance.ts';
import { ShopApi } from '../net/shop.ts';
import { clearPending, markPending } from './pendingCheckout.ts';
import { markBuyCancelled, markRetryBuy } from './retryBuy.ts';
import { drawable, setRoomSkinPref } from '../skin/roomSkin.ts';
import { ContextButton, Icon, TopBar } from '../ui/index.ts';
import { itemName } from './itemName.ts';
import { boughtItem } from './skinRows.ts';
import { SkinPreview } from './SkinPreview.tsx';
import '../screens/skins.css';

export const CHECKOUT_PATH = /^\/shop\/checkout\/([0-9a-f-]{36})\/?$/;
export const POLL_MS = 2_000;
export const SLOW_POLL_MS = 10_000;
export const SPINNER_AFTER_MS = 300;
export const SLOW_AFTER_MS = 30_000;
export const GIVE_UP_AFTER_MS = 5 * 60_000;

export function checkoutFromUrl(pathname: string): string | null {
  return CHECKOUT_PATH.exec(pathname)?.[1] ?? null;
}

const clock = (): number => Date.now();

type Phase = 'waiting' | 'slow' | 'paid' | 'failed';

export interface CheckoutReturnProps {
  readonly checkoutId: string;
  /** `skins` = back to «Скіни» (cancelled, «Спробувати ще», «Обрати зараз»); `hub` = «Зрозуміло». */
  readonly onDone: (to: 'skins' | 'hub') => void;
  readonly fetchFn?: typeof fetch;
  readonly now?: () => number;
}

export function CheckoutReturn({
  checkoutId,
  onDone,
  fetchFn = fetch,
  now = clock,
}: CheckoutReturnProps) {
  const { t, locale } = useI18n();
  const [phase, setPhase] = useState<Phase>('waiting');
  /** The bought item, from the purchase answer. */
  const [itemId, setItemId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [spinner, setSpinner] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  /** The page is on screen: the hub's bar can leave it while «Обрати зараз» still waits for the server. */
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const spin = window.setTimeout(() => setSpinner(true), SPINNER_AFTER_MS);
    let live = true;
    let timer: number | undefined;
    const start = now();
    void TOKENS.get().then((token) => {
      if (token === null || !live) return;
      const api = new ShopApi(ENDPOINT, token, fetchFn);
      const poll = async (): Promise<void> => {
        const c = await api.checkout(checkoutId);
        if (!live) return;
        if (c !== null) setItemId(c.itemId);
        // g6 H2-M1: «Скіни» keeps «Купити» of a payment still in progress waiting.
        if (c !== null && c.status !== 'open') clearPending(checkoutId);
        if (c?.status === 'paid') return setPhase('paid');
        if (c?.status === 'failed') return setPhase('failed');
        if (c?.status === 'cancelled' || c?.status === 'expired') {
          markBuyCancelled();
          return done.current('skins');
        }
        const age = now() - start;
        if (age >= GIVE_UP_AFTER_MS) return;
        if (age >= SLOW_AFTER_MS) {
          setPhase('slow');
          if (c !== null) markPending({ checkoutId, itemId: c.itemId, since: start });
        }
        timer = window.setTimeout(() => void poll(), age >= SLOW_AFTER_MS ? SLOW_POLL_MS : POLL_MS);
      };
      void poll();
    });
    return () => {
      live = false;
      window.clearTimeout(spin);
      window.clearTimeout(timer);
    };
  }, [checkoutId, fetchFn, now]);

  // Round-4 audit u4 M5: an item the catalogue does not list (sold by the server only) shows too, as in «Скіни».
  const item: CosmeticItem | undefined = itemId === null ? undefined : boughtItem(itemId);

  /** «Обрати зараз»: the bought field becomes the field of the player's rooms; a pawn set or dice is worn. */
  const chooseNow = async (): Promise<void> => {
    if (choosing) return;
    if (item?.class === 'skin' && drawable(item.id)) setRoomSkinPref(item.id);
    else if (item?.class === 'pawnSet' || item?.class === 'diceMaterial') {
      setChoosing(true);
      const token = await TOKENS.get();
      // Not worn (offline): «Скіни» still shows the item with «Обрати».
      if (token !== null) await equipItem(ENDPOINT, token, item.class, item.id, fetchFn);
      // Left through the bar meanwhile: the player's own choice of screen stands.
      if (!mounted.current) return;
    }
    onDone('skins');
  };

  /** g6 H1-H1: a field whose pack this client does not carry yet cannot be chosen; say so instead of a silent button. */
  const notYet = item?.class === 'skin' && !drawable(item.id);

  const figure =
    item === undefined ? null : (
      <figure className="checkout-item">
        <div className="skin-card-art">
          <SkinPreview item={item} />
        </div>
        <figcaption className="skin-card-name">{itemName(t, locale, item)}</figcaption>
      </figure>
    );

  return (
    <main className="screen checkout" data-testid="checkout" data-phase={phase}>
      {phase === 'waiting' && (
        // Round-5 audit ui-1 L1: the wait is the page's middle, with the item being bought once the server names it.
        <div className="checkout-body">
          {figure}
          <p className="checkout-status" role="status" aria-busy="true">
            {spinner && <span className="spin" aria-hidden="true" />}
            <span>{t('ui.shop.waiting')}</span>
          </p>
        </div>
      )}
      {phase === 'slow' && (
        <div className="checkout-body">
          {figure}
          <p className="checkout-status" role="status">
            {t('ui.shop.slow')}
          </p>
          <ContextButton onClick={() => onDone('hub')}>{t('ui.shop.slowOk')}</ContextButton>
        </div>
      )}
      {phase === 'paid' && (
        <>
          <TopBar
            title={t('ui.shop.success')}
            onBack={() => onDone('hub')}
            backLabel={t('ui.room.back')}
            backIcon={<Icon name="back" />}
          />
          {/* Round-5 audit ui-1 L2: the item and «Обрати зараз» as one block in the middle; sideways side by side. */}
          <div className="checkout-body">
            {figure}
            {notYet && (
              <p className="checkout-status" data-testid="checkout-not-yet">
                {t('ui.shop.fieldNotYet')}
              </p>
            )}
            <ContextButton
              busy={choosing}
              onClick={() => void chooseNow()}
              data-testid="checkout-choose"
            >
              {t(notYet ? 'ui.shop.toSkins' : 'ui.shop.chooseNow')}
            </ContextButton>
          </div>
        </>
      )}
      {phase === 'failed' && (
        <>
          <p role="alert">{t('ui.shop.failed')}</p>
          <ContextButton
            onClick={() => {
              // Scenario audit r2 group 6 L7: back to this item's buy card, not only to «Скіни».
              if (itemId !== null) markRetryBuy(itemId);
              onDone('skins');
            }}
            data-testid="checkout-retry"
          >
            {t('ui.shop.retry')}
          </ContextButton>
        </>
      )}
    </main>
  );
}
