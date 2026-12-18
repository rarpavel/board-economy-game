/**
 * `/shop/checkout/{checkoutId}`: where the provider sends the buyer back (issue 237, spec 129 decision 6, UX v2 §5
 * steps 5–6). Polls `GET /api/purchases/{id}` until the server-to-server confirmation lands (D72: the item is granted
 * only by the webhook, never here). Spinner after 300 ms; past 30 s «Оплата ще обробляється» and the poll goes on
 * slowly for 5 minutes (the item also shows by itself on the next visit to «Скіни»). Cancelled → back to the item
 * without a message; failed → «Оплата не пройшла. Гроші не списано» with «Спробувати ще».
 */
import { useEffect, useRef, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { ShopApi } from '../net/shop.ts';
import { ContextButton } from '../ui/index.ts';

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
  const { t } = useI18n();
  const [phase, setPhase] = useState<Phase>('waiting');
  const [spinner, setSpinner] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;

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
        if (c?.status === 'paid') return setPhase('paid');
        if (c?.status === 'failed') return setPhase('failed');
        if (c?.status === 'cancelled' || c?.status === 'expired') return done.current('skins');
        const age = now() - start;
        if (age >= GIVE_UP_AFTER_MS) return;
        if (age >= SLOW_AFTER_MS) setPhase('slow');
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

  return (
    <main className="screen checkout" data-testid="checkout" data-phase={phase}>
      {phase === 'waiting' && (
        <p role="status" aria-busy="true">
          {spinner && <span className="spin" aria-hidden="true" />} {t('ui.shop.waiting')}
        </p>
      )}
      {phase === 'slow' && (
        <>
          <p role="status">{t('ui.shop.slow')}</p>
          <ContextButton onClick={() => onDone('hub')}>{t('ui.shop.slowOk')}</ContextButton>
        </>
      )}
      {phase === 'paid' && (
        <>
          <h1>{t('ui.shop.success')}</h1>
          <ContextButton onClick={() => onDone('skins')} data-testid="checkout-choose">
            {t('ui.shop.chooseNow')}
          </ContextButton>
        </>
      )}
      {phase === 'failed' && (
        <>
          <p role="alert">{t('ui.shop.failed')}</p>
          <ContextButton onClick={() => onDone('skins')} data-testid="checkout-retry">
            {t('ui.shop.retry')}
          </ContextButton>
        </>
      )}
    </main>
  );
}
