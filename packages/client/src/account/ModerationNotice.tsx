/**
 * What moderation decided, on the hub (spec §25 З509, З510): a suspended player reads until when, which rule and how to
 * appeal; a player whose nick was replaced reads which rule it broke (З514); the player who reported someone reads the outcome once, until «Зрозуміло» on this device.
 */
import { useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { deviceStorage } from '../app/storage.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { OPERATOR_EMAIL } from '../legal/links.ts';
import { moderationNotices, type ModerationNotices } from '../net/me.ts';
import { NICK_RULE_TEXT, closeNickCard, nickCardClosed } from './nickReplaced.ts';
import { Button } from '../ui/index.ts';
import './account.css';

/** When the last outcome the player has read was decided. */
export const OUTCOME_SEEN_KEY = 'rl.report.outcomeSeen';

/** How often an open hub asks again. */
const REFRESH_MS = 5 * 60_000;

const REASON = {
  nick: 'ui.suspended.reason.nick',
  contact: 'ui.suspended.reason.contact',
  behavior: 'ui.suspended.reason.behavior',
  other: 'ui.suspended.reason.other',
} as const satisfies Record<string, MessageKey>;

const seen = (): string | null => deviceStorage().getItem(OUTCOME_SEEN_KEY);

export function ModerationNotice({ fetchFn }: { readonly fetchFn?: typeof fetch }) {
  const { t, locale } = useI18n();
  const [notices, setNotices] = useState<ModerationNotices | null>(null);
  const [read, setRead] = useState(seen);
  const [, setNickClosed] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const load = (): void => {
      if (document.visibilityState === 'hidden') return;
      void moderationNotices(ENDPOINT, TOKENS, fetchFn).then((n) => {
        // No answer keeps what is shown.
        if (live && n !== null) setNotices(n);
      });
    };
    load();
    // A hub left open follows a decision made, or a suspension ended, meanwhile.
    document.addEventListener('visibilitychange', load);
    const id = window.setInterval(load, REFRESH_MS);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', load);
      window.clearInterval(id);
    };
  }, [fetchFn]);

  const suspension = notices?.suspension ?? null;
  const outcome = notices?.reportOutcome ?? null;
  const nick = notices?.nickReplaced ?? null;
  return (
    <>
      {suspension !== null && (
        <section className="rl-card rl-deletion" role="alert" data-testid="suspended-notice">
          <p>
            {t('ui.suspended.until', {
              date: new Intl.DateTimeFormat(locale, {
                dateStyle: 'long',
                timeStyle: 'short',
              }).format(new Date(suspension.until)),
              reason: t(REASON[suspension.reason]),
            })}
          </p>
          <p className="meta">{t('ui.suspended.appeal', { email: OPERATOR_EMAIL })}</p>
        </section>
      )}
      {nick !== null && !nickCardClosed(nick.at) && (
        <section className="rl-card rl-deletion" data-testid="nick-replaced-card">
          <p role="status">
            {t('ui.profile.nickReplaced', {
              reason: t(NICK_RULE_TEXT[nick.rule]),
              email: OPERATOR_EMAIL,
            })}
          </p>
          <Button
            variant="text"
            data-testid="nick-replaced-ok"
            onClick={() => {
              closeNickCard(nick.at);
              setNickClosed(nick.at);
            }}
          >
            {t('ui.account.ok')}
          </Button>
        </section>
      )}
      {outcome !== null && outcome.at !== read && (
        <section className="rl-card rl-deletion" data-testid="report-outcome">
          <p role="status">
            {t(outcome.status === 'actioned' ? 'ui.report.actioned' : 'ui.report.dismissed', {
              email: OPERATOR_EMAIL,
            })}
          </p>
          <Button
            variant="text"
            data-testid="report-outcome-ok"
            onClick={() => {
              deviceStorage().setItem(OUTCOME_SEEN_KEY, outcome.at);
              setRead(outcome.at);
            }}
          >
            {t('ui.account.ok')}
          </Button>
        </section>
      )}
    </>
  );
}
