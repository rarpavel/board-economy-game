/**
 * «Перенести сесію» (#94 decision 6, D131): a guest of this browser gets a one-use code for another browser or
 * device. Shown only when this browser has a guest; the code is not kept anywhere but on screen.
 */
import { useEffect, useRef, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { startOver } from '../app/sessionCheck.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { watchTransfer } from '../net/sessionMoved.ts';
import { requestTransferCode, type TransferResult } from '../net/sessionTransfer.ts';
import { Banner, Button, Icon } from '../ui/index.ts';

export function TransferSession() {
  const { t, locale } = useI18n();
  const [hasGuest, setHasGuest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TransferResult | null>(null);
  const [copied, setCopied] = useState(false);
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
      await startOver(null);
      return;
    }
    // Group 3 H4: tell this device when the code is claimed elsewhere.
    if (result.ok)
      watchTransfer({
        endpoint: ENDPOINT,
        token,
        expiresAt: result.expiresAt,
        currentToken: () => TOKENS.get(),
        onMoved: () => void startOver('moved'),
      });
    setResult(result);
    setCopied(false);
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
        <>
          {/* Clarity audit r4 M16 (spec §25 З442): the code large, with «Копіювати», and where to type it. */}
          <div className="rl-transfer-box">
            <span className="fr-code-value num" aria-hidden="true" data-testid="transfer-code-big">
              {result.code}
            </span>
            {navigator.clipboard !== undefined && (
              <Button
                data-testid="transfer-copy"
                onClick={() =>
                  void navigator.clipboard.writeText(result.code).then(
                    () => setCopied(true),
                    () => setCopied(false),
                  )
                }
              >
                <Icon name={copied ? 'check' : 'copy'} size={18} />
                {copied ? t('ui.friends.copied') : t('ui.friends.copy')}
              </Button>
            )}
          </div>
          <p ref={codeRef} role="status" className="rl-transfer-code" data-testid="transfer-code">
            {t('ui.settings.transfer.code', {
              code: result.code,
              time: new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(
                result.expiresAt,
              ),
            })}
          </p>
          <p className="meta" data-testid="transfer-where">
            {t('ui.settings.transfer.where')}
          </p>
        </>
      )}
      {result?.ok === false && (
        <Banner tone="hint" role="alert">
          {t(result.error === 'rate' ? 'ui.settings.transfer.rate' : 'ui.hub.noConnection')}
        </Banner>
      )}
    </div>
  );
}
