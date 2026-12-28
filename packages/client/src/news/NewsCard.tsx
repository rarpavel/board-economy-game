/**
 * Hub card «Що нового» (D67, spec 94 decision 8, spec §25 З720, texts §4.320): up to three lines, each opens its
 * screen in one tap and leaves the card; «Зрозуміло» closes it for good on this device. It stands under «Грати».
 * Not for a player without a finished match: the game of their first day is not news, so it is remembered as seen.
 * Not beside the install card (З800), which goes first. A nudge, so never for 13–17 (spec 121 decision 6).
 */
import { useEffect, useRef, useState } from 'react';
import { analytics } from '../analytics/instance.ts';
import { useConsent } from '../analytics/useConsent.ts';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { loadPolicy } from '../net/me.ts';
import { installWaits, useInstallWay } from '../push/install.ts';
import { Button, Icon } from '../ui/index.ts';
import { markNewsSeen, NEWS, NEWS_MAX, seenNews, type NewsItem, type NewsTarget } from './news.ts';
import './news.css';

export interface NewsCardProps {
  /** No finished match yet; null while unknown. */
  readonly newcomer: boolean | null;
  readonly onOpen: (to: NewsTarget) => void;
  readonly hidden?: boolean;
  /** Injected in tests. */
  readonly news?: readonly NewsItem[];
}

export function NewsCard({ newcomer, onOpen, hidden = false, news = NEWS }: NewsCardProps) {
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  const consent = useConsent(analytics());
  const [seen, setSeen] = useState(seenNews);
  /** `policy.nudges` of the server; false until it answers. */
  const [allowed, setAllowed] = useState(false);
  const install = installWaits(useInstallWay());
  /** The install card was up on this visit: answering it does not bring the next question at once. */
  const [installFirst, setInstallFirst] = useState(install);
  if (install && !installFirst) setInstallFirst(true);

  const items = news.filter((n) => !seen.includes(n.id)).slice(0, NEWS_MAX);
  const due =
    !hidden && !installFirst && newcomer === false && consent !== 'pending' && items.length > 0;

  useEffect(() => {
    if (newcomer === true)
      setSeen(
        markNewsSeen(
          news.map((n) => n.id),
          news,
        ),
      );
  }, [newcomer, news]);

  useEffect(() => {
    if (!due) return;
    let live = true;
    void loadPolicy(ENDPOINT, TOKENS).then((p) => {
      if (live) setAllowed(p?.nudges === true);
    });
    return () => {
      live = false;
    };
  }, [due]);

  if (!due || !allowed) return null;
  return (
    <section className="rl-card rl-news" aria-labelledby="news-h" data-testid="news-card">
      <div className="rl-news-head">
        <h2 id="news-h" ref={heading} tabIndex={-1}>
          {t('ui.news.title')}
        </h2>
        <Button
          variant="text"
          data-testid="news-ok"
          onClick={() =>
            setSeen(
              markNewsSeen(
                news.map((n) => n.id),
                news,
              ),
            )
          }
        >
          {t('ui.news.ok')}
        </Button>
      </div>
      <ul>
        {items.map((n) => (
          <li key={n.id}>
            <Button
              className="rl-news-item"
              data-testid={`news-${n.to}`}
              onClick={() => {
                // The line goes away: a panel that closes gives the focus back to the card (HubPanel).
                heading.current?.focus({ preventScroll: true });
                setSeen(markNewsSeen([n.id], news));
                onOpen(n.to);
              }}
            >
              <Icon name={n.icon} />
              <span>{t(n.text)}</span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
