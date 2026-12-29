/**
 * «Поділитися» after the challenge of a day (spec §25 З1020, texts §4.491): a line with the date and the round, never what
 * the goal was, through the system's menu or, without one, the clipboard. Nothing goes to the server.
 */
import { useState } from 'react';
import type { DayId } from '@rollisle/protocol/day';
import { copyText } from '../app/copyText.ts';
import { siteOrigin } from '../app/siteOrigin.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button, Icon } from '../ui/index.ts';
import { dayText } from './name.ts';

export function ShareDay({
  day,
  round,
  total,
}: {
  readonly day: DayId;
  readonly round: number;
  readonly total: number;
}) {
  const { t, locale } = useI18n();
  const [said, setSaid] = useState('');
  const text = t('ui.daily.shareText', {
    date: dayText(locale, day),
    n: round,
    total,
    link: siteOrigin(),
  });
  const share = async (): Promise<void> => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        // The menu did not open: the text is copied below.
      }
    }
    setSaid((await copyText(text)) ? t('ui.friends.copied') : text);
  };
  return (
    <div className="challenge-share">
      <Button data-testid="daily-share" onClick={() => void share()}>
        <Icon name="share" size={20} />
        {t('ui.results.share')}
      </Button>
      <span className="meta" role="status">
        {said}
      </span>
    </div>
  );
}
