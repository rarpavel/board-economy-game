/**
 * Settings → «Допомога» → «Вказано не той вік» (DPIA К2, spec §25 З840): a one-use code and a ready letter, so support can
 * find a player without an email (docs/ops/support.md, template 7). The same for every player: neither the row nor the
 * answer tells how the game treats the age. Hidden until this browser has a player.
 */
import { useEffect, useRef, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { OPERATOR_EMAIL } from '../legal/links.ts';
import { AccountApi, type AgeCode } from '../net/account.ts';
import { Button } from '../ui/index.ts';
import { LetterCopy } from './LetterCopy.tsx';
import { reportMailto } from './problemReport.ts';
import { SettingName } from './SettingRow.tsx';

export function WrongAge({ api: given }: { /** Injected in tests. */ readonly api?: AccountApi }) {
  const { t, locale } = useI18n();
  const [api] = useState(() => given ?? new AccountApi(ENDPOINT, TOKENS));
  const [hasPlayer, setHasPlayer] = useState(given !== undefined);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AgeCode | null>(null);
  /** Taps on the mail link of the current code. */
  const [taps, setTaps] = useState(0);
  const answer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (given !== undefined) return;
    let live = true;
    void TOKENS.get().then((token) => {
      if (live) setHasPlayer(token !== null);
    });
    return () => {
      live = false;
    };
  }, [given]);
  // The answer opens under the button, which can be the last thing above the phone's bottom bar.
  useEffect(() => {
    if (result !== null) answer.current?.scrollIntoView?.({ block: 'nearest' });
  }, [result]);

  if (!hasPlayer) return null;

  /** An open question, not a ready «I am an adult»: support acts on the player's own words. */
  const letter = (code: string): string =>
    [t('ui.age.wrong.letterCode', { code }), t('ui.age.wrong.letterWhat'), ''].join('\n');

  const ask = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setResult(await api.ageCode());
    setTaps(0);
    setBusy(false);
  };

  return (
    <>
      <div className="rl-set-row rl-set-row--action">
        <Button variant="text" disabled={busy} onClick={() => void ask()} data-testid="wrong-age">
          {t('ui.age.wrong')}
        </Button>
      </div>
      <div ref={answer} className="rl-transfer-code">
        {result !== null && 'code' in result && (
          <>
            <p role="status" className="rl-set-row" data-testid="wrong-age-code">
              {t('ui.age.wrong.code', {
                code: result.code,
                date: new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(result.until),
              })}
            </p>
            <p className="rl-set-row rl-set-note">
              {t('ui.age.wrong.how', { email: OPERATOR_EMAIL })}
            </p>
            <a
              className="rl-set-row rl-set-link"
              href={reportMailto(t('ui.age.wrong.subject'), letter(result.code))}
              data-testid="wrong-age-mail"
              onClick={() => setTaps((n) => n + 1)}
            >
              <SettingName icon="mail" label={t('ui.age.wrong.mail')} />
            </a>
            <LetterCopy key={result.code} text={letter(result.code)} tap={taps} />
          </>
        )}
        {result !== null && 'refused' in result && (
          <p role="alert" className="rl-set-row rl-set-note" data-testid="wrong-age-refused">
            {t(result.refused === 'rateLimited' ? 'ui.age.wrong.rate' : 'ui.hub.noConnection')}
          </p>
        )}
      </div>
    </>
  );
}
