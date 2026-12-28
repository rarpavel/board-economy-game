/**
 * «Повідомити про проблему» (spec §25 З670, D930): one tap opens a letter to support with the version, the device and
 * the match already in it. A browser does not tell whether a mail app opened, so the same tap also shows the text to
 * copy and the address. In Settings, the match menu and on the crash screen.
 */
import { useEffect, useRef, useState } from 'react';
import { copyText } from '../app/copyText.ts';
import { tabStorage } from '../app/storage.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { OPERATOR_EMAIL } from '../legal/links.ts';
import { CLIENT_BUILD } from '../net/bundle.ts';
import { lastMatchId } from '../net/connection.ts';
import { Button } from '../ui/index.ts';
import { reportMailto, reportText } from './problemReport.ts';
import { SettingName } from './SettingRow.tsx';

type Copied = 'none' | 'text' | 'address' | 'failed';

export function ReportProblem({ error }: { readonly error?: unknown }) {
  const { t } = useI18n();
  const [at, setAt] = useState(() => new Date());
  const [tapped, setTapped] = useState(false);
  const [copied, setCopied] = useState<Copied>('none');
  const help = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const address = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (tapped) help.current?.scrollIntoView?.({ block: 'nearest' });
  }, [tapped]);

  const textAt = (when: Date): string =>
    reportText(t, {
      build: CLIENT_BUILD,
      userAgent: navigator.userAgent,
      width: window.innerWidth,
      height: window.innerHeight,
      pixelRatio: window.devicePixelRatio,
      matchId: lastMatchId(tabStorage()),
      at: when,
      error,
    });
  const text = textAt(at);
  const copy = async (what: 'text' | 'address', button: HTMLButtonElement): Promise<void> => {
    const ok =
      what === 'text'
        ? await copyText(text, field.current)
        : await copyText(OPERATOR_EMAIL, address.current);
    // The selection took the focus; on a failure it stays there, for the player's own «Copy».
    if (ok) button.focus({ preventScroll: true });
    setCopied(ok ? what : 'failed');
  };

  const said: Readonly<Record<Copied, MessageKey>> = {
    none: 'ui.problem.fallback',
    text: 'ui.friends.copied',
    address: 'ui.friends.copied',
    failed: 'ui.problem.copyFailed',
  };

  return (
    <>
      <a
        className="rl-set-row rl-set-link"
        href={reportMailto(t('ui.problem.subject'), text)}
        data-testid="report-problem"
        onClick={(e) => {
          // The time of the tap, not of the screen: the browser follows the address after this handler.
          const now = new Date();
          e.currentTarget.href = reportMailto(t('ui.problem.subject'), textAt(now));
          setAt(now);
          setTapped(true);
          setCopied('none');
        }}
      >
        <SettingName icon="alert" label={t('ui.problem.title')} />
      </a>
      {/* Always there, so a screen reader hears each change. */}
      <div className="rl-report-status">
        <p role="status" className="visually-hidden">
          {tapped ? t(said[copied]) : ''}
        </p>
      </div>
      {tapped && (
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
