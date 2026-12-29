/**
 * Hub inbox (issue 110 decision 7): a friend's room invite as a banner with «Приєднатися» / «Не зараз». Asks
 * `GET /api/inbox` on load and every 10 s (group 4 M3: a room invite should not wait half a minute) while the page is visible (push, issue 120, carries the urgent part).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { FriendsApi, type InboxInvite } from '../net/friends.ts';
import { Banner, Button } from '../ui/index.ts';

export const INBOX_POLL_MS = 10_000;

export interface InboxBannerProps {
  /** Joins the room by its code, as the code field of the hub does. */
  readonly onJoin: (code: string) => void;
  /** How many friend requests wait, on each answer (scenario audit g6 G2-H2: the badge on «Друзі»). */
  readonly onRequests?: (n: number) => void;
  /** З730: an invite is on screen, so the hub does not offer to gather the same people beside it. */
  readonly onOpen?: (open: boolean) => void;
  readonly fetchFn?: typeof fetch;
}

const withTag = (nick: string, tag: number | null): string =>
  tag === null ? nick : `${nick} #${String(tag).padStart(4, '0')}`;

export function InboxBanner({ onJoin, onRequests, onOpen, fetchFn = fetch }: InboxBannerProps) {
  const requestsTo = useRef(onRequests);
  requestsTo.current = onRequests;
  const { t } = useI18n();
  const [api, setApi] = useState<FriendsApi | null>(null);
  const [invites, setInvites] = useState<readonly InboxInvite[]>([]);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    // A device with no session yet has no inbox: the guest appears with the first room.
    void TOKENS.get().then((token) => {
      if (live && token !== null) setApi(new FriendsApi(ENDPOINT, token, fetchFn));
    });
    return () => {
      live = false;
    };
  }, [fetchFn]);

  const load = useCallback(async (): Promise<void> => {
    if (api === null || document.visibilityState !== 'visible') return;
    const box = await api.inboxWithRequests();
    if (box === null) return;
    setInvites(box.invites);
    requestsTo.current?.(box.requests);
  }, [api]);

  useEffect(() => {
    if (api === null) return;
    void load();
    const id = window.setInterval(() => void load(), INBOX_POLL_MS);
    const onShow = (): void => void load();
    document.addEventListener('visibilitychange', onShow);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [api, load]);

  const first = invites[0];
  const open = first !== undefined;
  useEffect(() => onOpen?.(open), [open, onOpen]);
  if (first === undefined) {
    return gone ? (
      <Banner tone="hint" testId="inbox-gone">
        {t('ui.inbox.gone')}
      </Banner>
    ) : null;
  }
  const drop = (): void => setInvites((list) => list.filter((i) => i.id !== first.id));
  return (
    <section className="rl-card inbox" data-testid="inbox" aria-live="polite">
      <p>
        {first.nick === null
          ? t('ui.inbox.inviteNoNick')
          : t('ui.inbox.invite', { nick: withTag(first.nick, first.tag) })}
      </p>
      <div className="card-actions">
        <Button
          variant="primary"
          aria-disabled={busy}
          onClick={() => {
            if (api === null || busy) return;
            setBusy(true);
            void api.acceptInvite(first.id).then((code) => {
              setBusy(false);
              drop();
              if (code === null) setGone(true);
              else onJoin(code);
            });
          }}
        >
          {t('ui.inbox.join')}
        </Button>
        <button
          type="button"
          aria-disabled={busy}
          onClick={() => {
            if (api === null || busy) return;
            drop();
            void api.dismissInvite(first.id);
          }}
        >
          {t('ui.inbox.later')}
        </button>
      </div>
    </section>
  );
}
