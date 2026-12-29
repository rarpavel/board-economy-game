/**
 * «Повідомити про проблему» (spec §25 З670, D930): one tap opens a letter to support with the version, the device and
 * the match already in it. A browser does not tell whether a mail app opened, so the same tap also shows the text to
 * copy and the address. In Settings, the match menu, on the results and on the crash screen.
 */
import { useState } from 'react';
import { tabStorage } from '../app/storage.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { CLIENT_BUILD } from '../net/bundle.ts';
import { lastMatchId } from '../net/connection.ts';
import { LetterCopy } from './LetterCopy.tsx';
import { reportMailto, reportText } from './problemReport.ts';
import { SettingName } from './SettingRow.tsx';

export function ReportProblem({ error }: { readonly error?: unknown }) {
  const { t } = useI18n();
  const [at, setAt] = useState(() => new Date());
  const [taps, setTaps] = useState(0);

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
          setTaps((n) => n + 1);
        }}
      >
        <SettingName icon="alert" label={t('ui.problem.title')} />
      </a>
      <LetterCopy text={text} tap={taps} />
    </>
  );
}
