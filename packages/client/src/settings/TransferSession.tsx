/**
 * «Перенести сесію» (#94 decision 6, D131): a guest of this browser gets a one-use code for another browser or
 * device. Shown only when this browser has a guest; the code is not kept anywhere but on screen.
 */
import { useEffect, useRef, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { deviceStorage, tabStorage } from '../app/storage.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { MOVED_KEY, watchTransfer } from '../net/sessionMoved.ts';
import { requestTransferCode, type TransferResult } from '../net/sessionTransfer.ts';
import { forgetOnboarded } from '../onboarding/state.ts';
import { Banner, Button } from '../ui/index.ts';

/** This browser forgets its guest and starts over from the first-launch steps; `moved` says why there. */
async function startOver(moved: boolean): Promise<void> {
  await TOKENS.clear();
  forgetOnboarded(deviceStorage());
  if (moved) {
    try {
      tabStorage().setItem(MOVED_KEY, '1');
    } catch {
      // Storage blocked: start over without the note.
    }
  }
  location.reload();
}

export function TransferSession() {
  const { t, locale } = useI18n();
  const [hasGuest, setHasGuest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TransferResult | null>(null);
  const codeRef = useRef<HTMLParagraphElement>(null);
  // g6 F3-M1: the code appears under the fold on a small phone; it comes into view.
  useEffect(() => {
    if (result?.ok === true) codeRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [result]);

  useEffect(() => {
    let live = true;
    void TOKENS.get().then((token) => {
      if (live) setHasGuest(token !== null);
    });
    return () => {
      live = false;
    };
  }, []);

  if (!hasGuest) return null;

  const ask = async (): Promise<void> => {
    const token = await TOKENS.get();
    if (token === null || busy) return;
    setBusy(true);
    const result = await requestTransferCode(ENDPOINT, token);
    if (!result.ok && result.error === 'ended') {
      // The session moved away (or expired): this browser starts over from the first-launch steps.
      await startOver(false);
      return;
    }
    // Group 3 H4: tell this device when the code is claimed elsewhere.
    if (result.ok)
      watchTransfer({
        endpoint: ENDPOINT,
        token,
        expiresAt: result.expiresAt,
        currentToken: () => TOKENS.get(),
        onMoved: () => void startOver(true),
      });
    setResult(result);
    setBusy(false);
  };

  return (
    <div className="settings-group" data-testid="transfer-settings">
      <p className="meta" id="transfer-why">
        {t('ui.settings.transfer.why')}
      </p>
      <Button disabled={busy} aria-describedby="transfer-why" onClick={() => void ask()}>
        {t('ui.settings.transfer')}
      </Button>
      {result?.ok === true && (
        <p ref={codeRef} role="status" className="rl-transfer-code" data-testid="transfer-code">
          {t('ui.settings.transfer.code', {
            code: result.code,
            time: new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(result.expiresAt),
          })}
        </p>
      )}
      {result?.ok === false && (
        <Banner tone="hint" role="alert">
          {t(result.error === 'rate' ? 'ui.settings.transfer.rate' : 'ui.hub.noConnection')}
        </Banner>
      )}
    </div>
  );
}
