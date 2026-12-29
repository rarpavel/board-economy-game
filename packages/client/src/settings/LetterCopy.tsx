/**
 * «Лист не відкрився?» under a mail link to support (spec §25 З670, З840): the address and the letter's text to copy, since
 * a browser does not tell whether a mail app opened. Closed until the first tap.
 */
import { useEffect, useRef, useState } from 'react';
import { copyText } from '../app/copyText.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { OPERATOR_EMAIL } from '../legal/links.ts';
import { Button } from '../ui/index.ts';

type Copied = 'none' | 'text' | 'address' | 'failed';

export function LetterCopy({
  text,
  tap,
}: {
  readonly text: string;
  /** How many times the link was tapped; 0 keeps it closed, and each tap forgets what was copied. */
  readonly tap: number;
}) {
  const { t } = useI18n();
  const [done, setDone] = useState<{ readonly tap: number; readonly what: Copied }>({
    tap: 0,
    what: 'none',
  });
  const copied = done.tap === tap ? done.what : 'none';
  const help = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const address = useRef<HTMLTextAreaElement>(null);
  const open = tap > 0;
  useEffect(() => {
    if (open) help.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);

  const copy = async (what: 'text' | 'address', button: HTMLButtonElement): Promise<void> => {
    const ok =
      what === 'text'
        ? await copyText(text, field.current)
        : await copyText(OPERATOR_EMAIL, address.current);
    // The selection took the focus; on a failure it stays there, for the player's own «Copy».
    if (ok) button.focus({ preventScroll: true });
    setDone({ tap, what: ok ? what : 'failed' });
  };

  const said: Readonly<Record<Copied, MessageKey>> = {
    none: 'ui.problem.fallback',
    text: 'ui.friends.copied',
    address: 'ui.friends.copied',
    failed: 'ui.problem.copyFailed',
  };

  return (
    <>
      {/* Always there, so a screen reader hears each change. */}
      <div className="rl-report-status">
        <p role="status" className="visually-hidden">
          {open ? t(said[copied]) : ''}
        </p>
      </div>
      {open && (
        <div ref={help} className="rl-report" data-testid="report-copy">
          <p>{t('ui.problem.fallback')}</p>
          <textarea
            ref={address}
            className="rl-report-text"
            rows={1}
            readOnly
            value={OPERATOR_EMAIL}
            aria-label={t('ui.problem.address')}
          />
          <Button
            data-testid="report-copy-address"
            onClick={(e) => void copy('address', e.currentTarget)}
          >
            {t(copied === 'address' ? 'ui.friends.copied' : 'ui.problem.copyAddress')}
          </Button>
          <textarea
            ref={field}
            className="rl-report-text"
            rows={7}
            readOnly
            value={text}
            aria-label={t('ui.problem.text')}
            data-testid="report-text"
          />
          <Button
            data-testid="report-copy-text"
            onClick={(e) => void copy('text', e.currentTarget)}
          >
            {t(copied === 'text' ? 'ui.friends.copied' : 'ui.problem.copyText')}
          </Button>
          {copied === 'failed' && <p>{t('ui.problem.copyFailed')}</p>}
        </div>
      )}
    </>
  );
}
