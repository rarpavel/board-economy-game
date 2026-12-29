/**
 * «Друзі» from the hub (UX v2 §4.1, issue 116 decision 2, issue 110): incoming requests on top with «Прийняти» /
 * «Відхилити», friend rows with the status as text (online first), «Видалити з друзів» behind «…», the empty state,
 * and «Додати»: my code with copy / share, and a friend's code with the error lines of UX v2 §4.1.
 * «Ліга», recent players, block and report and room invites come in later parts. «Назад» and Esc go to the hub.
 * UI redesign S9: TopBar, segmented tabs with icons, friends as rows with an initials avatar (green dot when online),
 * the empty state with an icon, «Мій код» as a large code with copy and share.
 */
import { OPERATOR_EMAIL } from '../legal/links.ts';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { copyText } from '../app/copyText.ts';
import { ENDPOINT, hubToken } from '../app/endpoint.ts';
import { siteOrigin } from '../app/siteOrigin.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import {
  FriendsApi,
  sortFriends,
  type CodeOwner,
  type Friend,
  type FriendsView,
  type RecentPlayer,
  type RequestsFrom,
} from '../net/friends.ts';
import { normaliseCode } from '../net/connection.ts';
import { Banner, Button, Icon, Tabs, TopBar, tabId } from '../ui/index.ts';
import { Select } from '../ui/forms/index.ts';
import { ReportReasons } from '../match/ReportReasons.tsx';
import { initialsOf, League } from './League.tsx';
import { INBOX_POLL_MS } from './InboxBanner.tsx';
import { useWatchFriend } from '../watch/useWatchFriend.tsx';
import './friends.css';

export interface FriendsProps {
  readonly onBack: () => void;
  /** A `/f/{code}` link fills the friend's code (issue 116 decision 1). */
  readonly code?: string | null;
  /** Issue 110 decision 7: «Запросити» in a friend row (not while the friend is in a match). */
  /** The nick names the friend in the hub's «Запрошення надіслано» line (clarity audit r2 menus L7). */
  readonly onInvite?: (userId: string, nick: string) => void;
  /** The weekly push opens `/league` (issue 115): the screen starts on «Ліга». */
  readonly tab?: 'friends' | 'league';
  /** The screen switched its own tab (the hub's bar marks «Друзі» or «Ліга» to match). */
  readonly onTab?: (tab: 'friends' | 'league') => void;
  /** The league's guest call: open «Профіль → Акаунт» on the linking form. */
  readonly onLink?: () => void;
  /** How many friend requests wait, whenever the list loads (the hub's badge on «Друзі»). */
  readonly onRequests?: (n: number) => void;
  readonly fetchFn?: typeof fetch;
}

/** How often an open «Друзі» asks for new requests and statuses (as the hub's inbox, only while visible). */
export const FRIENDS_POLL_MS = INBOX_POLL_MS;

const REFUSAL_TEXT: Record<string, MessageKey> = {
  ownCode: 'ui.friends.err.ownCode',
  notFound: 'ui.friends.err.notFound',
  notShared: 'ui.friends.err.notFound',
  alreadyFriends: 'ui.friends.err.alreadyFriends',
  requestOpen: 'ui.friends.err.requestOpen',
  limit: 'ui.friends.err.limit',
  closed: 'ui.friends.err.closed',
  suspended: 'ui.account.suspended',
  rate: 'ui.friends.err.rate',
  failed: 'ui.hub.noConnection',
};

const withTag = (nick: string, tag: number | null): string =>
  tag === null ? nick : `${nick} #${String(tag).padStart(4, '0')}`;

export function Friends({
  onBack,
  code: linked = null,
  onInvite,
  tab: firstTab = 'friends',
  onTab,
  onLink,
  onRequests,
  fetchFn = fetch,
}: FriendsProps) {
  const { t } = useI18n();
  const [api, setApi] = useState<FriendsApi | null>(null);
  const [view, setView] = useState<FriendsView | null | 'loading'>('loading');
  const [code, setCode] = useState(linked ?? '');
  const [line, setLine] = useState<MessageKey | null>(null);
  /** The line answers the code field, not a tap on a recent player (З1041). */
  const [lineOfCode, setLineOfCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [tab, setOwnTab] = useState<'friends' | 'league'>(firstTab);
  const tabs = useId();
  const panel = `${tabs}-panel`;
  const setTab = (next: 'friends' | 'league'): void => {
    setOwnTab(next);
    onTab?.(next);
  };
  const [recent, setRecent] = useState<readonly RecentPlayer[]>([]);
  /** Block asks first (decision 5): the person whose confirmation is open. */
  const [confirm, setConfirm] = useState<string | null>(null);
  /** D314: the person whose report reasons are open. */
  const [reasons, setReasons] = useState<string | null>(null);
  const [note, setNote] = useState<MessageKey | null>(null);
  const watch = useWatchFriend(() => setNote('ui.watch.failed'));
  /** D310: «Змінити код» asks first. */
  const [codeConfirm, setCodeConfirm] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // A layer over this screen (З930) took its own Escape.
      if (e.key === 'Escape' && !e.defaultPrevented) onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  useEffect(() => {
    let live = true;
    void hubToken(fetchFn).then(async (token) => {
      const a = token === null ? null : new FriendsApi(ENDPOINT, token, fetchFn);
      const [v, r] = a === null ? [null, null] : await Promise.all([a.load(), a.recent()]);
      if (!live) return;
      setApi(a);
      setView(v);
      setRecent(r ?? []);
    });
    return () => {
      live = false;
    };
  }, [fetchFn]);

  /** Bumped by every load: a poll answer that started before a later load (an Accept) is dropped as stale. */
  const loads = useRef(0);
  const reload = useCallback(async (): Promise<void> => {
    if (api === null) return;
    loads.current += 1;
    const [v, r] = await Promise.all([api.load(), api.recent()]);
    if (v !== null) setView(v);
    if (r !== null) setRecent(r);
  }, [api]);

  // Scenario audit g6 G2-H2: a request sent while the screen is open shows up without leaving it.
  // Only on the «Друзі» tab: «Ліга» renders here too and does not need the list.
  useEffect(() => {
    if (api === null || tab !== 'friends') return;
    const refresh = (): void => {
      if (document.visibilityState !== 'visible') return;
      const mine = ++loads.current;
      void api.load().then((v) => {
        if (v !== null && mine === loads.current) setView(v);
      });
    };
    const id = window.setInterval(refresh, FRIENDS_POLL_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [api, tab]);

  const requestsTo = useRef(onRequests);
  requestsTo.current = onRequests;
  const waiting = view !== null && view !== 'loading' ? view.incoming.length : null;
  useEffect(() => {
    if (waiting !== null) requestsTo.current?.(waiting);
  }, [waiting]);

  // Scenario audit r2 group 6 L5: «Запит надіслано» goes away once the request is answered (a friend more in the list).
  const friendCount = view !== null && view !== 'loading' ? view.friends.length : null;
  const friendsWhenSent = useRef<number | null>(null);
  useEffect(() => {
    if (line !== 'ui.friends.sent') {
      friendsWhenSent.current = null;
      return;
    }
    if (friendCount === null) return;
    if (friendsWhenSent.current === null || friendCount < friendsWhenSent.current)
      friendsWhenSent.current = friendCount;
    else if (friendCount > friendsWhenSent.current) {
      setLine(null);
      // Scenario audit r3 g4 L-6: the link card's own copy of «Запит надіслано» says it was answered, too.
      setLinkLine((l) => (l === 'ui.friends.sent' ? 'ui.friends.added' : l));
    }
  }, [line, friendCount]);

  // Scenario audit r2 group 4 H-1: a `/f/{code}` link opens a card on top that names who it adds (when the privacy
  // rules let the server say) with «Додати в друзі»; the code field below stays filled as before.
  const linkedCode = linked === null ? null : normaliseCode(linked);
  const [owner, setOwner] = useState<CodeOwner | null | 'loading'>('loading');
  const [linkDone, setLinkDone] = useState(false);
  const [linkLine, setLinkLine] = useState<MessageKey | null>(null);
  useEffect(() => {
    if (api === null || linkedCode === null) return;
    let live = true;
    setOwner('loading');
    setLinkDone(false);
    setLinkLine(null);
    void api.ownerOfCode(linkedCode).then((o) => {
      if (live) setOwner(o);
    });
    return () => {
      live = false;
    };
  }, [api, linkedCode]);

  // Scenario audit r3 g4 L-6: the link's owner is already in the list (they accepted): the card says so.
  const ownerIsFriend =
    owner !== null &&
    owner !== 'loading' &&
    !owner.own &&
    owner.nick !== null &&
    view !== null &&
    view !== 'loading' &&
    view.friends.some((f) => f.nick === owner.nick && f.tag === owner.tag);
  const linkShown: MessageKey | null = ownerIsFriend ? 'ui.friends.added' : linkLine;

  const send = async (raw: string): Promise<void> => {
    if (api === null || busy) return;
    setLineOfCode(true);
    const normal = normaliseCode(raw);
    if (normal === null) {
      setLine('ui.friends.err.notFound');
      return;
    }
    setBusy(true);
    const result = await api.requestByCode(normal, linked !== null ? 'link' : 'code');
    setBusy(false);
    const said: MessageKey =
      'ok' in result
        ? result.ok === 'sent'
          ? 'ui.friends.sent'
          : 'ui.friends.added'
        : (REFUSAL_TEXT[result.refused] ?? 'ui.hub.noConnection');
    setLine(said);
    if (normal === linkedCode) setLinkLine(said);
    if ('ok' in result) {
      setCode('');
      if (normal === linkedCode) setLinkDone(true);
      await reload();
    }
  };

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    await send(code);
  };

  /** Decision 3: one tap after a shared match; the answer goes to the line under the code field. */
  const addRecent = async (userId: string, matchId: string | null): Promise<void> => {
    if (api === null || busy || matchId === null) return;
    setBusy(true);
    setLineOfCode(false);
    const result = await api.requestAfterGame(userId, matchId);
    setBusy(false);
    if ('ok' in result) {
      setLine(result.ok === 'sent' ? 'ui.friends.sent' : 'ui.friends.added');
      await reload();
    } else setLine(REFUSAL_TEXT[result.refused] ?? 'ui.hub.noConnection');
  };

  const act = async (
    run: () => Promise<boolean>,
    done: MessageKey | null = null,
  ): Promise<void> => {
    if (busy) return;
    setBusy(true);
    const ok = await run();
    setBusy(false);
    setMenu(null);
    setConfirm(null);
    setReasons(null);
    setCodeConfirm(false);
    setNote(ok ? done : 'ui.hub.noConnection');
    if (ok) await reload();
  };

  /** D310: «Змінити код»; past the daily limit the note says when it works again. */
  const newCode = async (): Promise<void> => {
    if (api === null || busy) return;
    setBusy(true);
    const code = await api.changeCode();
    setBusy(false);
    setCodeConfirm(false);
    setNote(
      code === 'limit'
        ? 'ui.friends.err.codeLimit'
        : code === null
          ? 'ui.hub.noConnection'
          : 'ui.friends.codeChanged',
    );
    if (code !== null && code !== 'limit') await reload();
  };

  /** «…» of a friend or a recent player: remove (friends only), block with a confirmation, report the nick. */
  /** A null nick is a 13–17 recent player (D336): the menu names them without one. */
  const personMenu = (
    p: { userId: string; nick: string | null; tag: number | null },
    friend: boolean,
  ) => {
    const name = p.nick === null ? null : withTag(p.nick, p.tag);
    return (
      <>
        <button
          type="button"
          className="fr-more"
          aria-expanded={menu === p.userId}
          aria-label={
            name === null ? t('ui.friends.recentNoNick') : t('ui.react.player', { nick: name })
          }
          onClick={() => {
            setMenu((m) => (m === p.userId ? null : p.userId));
            setConfirm(null);
            setReasons(null);
          }}
        >
          …
        </button>
        {menu === p.userId && reasons === p.userId && (
          <ReportReasons
            busy={busy}
            onCancel={() => setReasons(null)}
            onPick={(reason) =>
              void act(
                () => api?.report(p.userId, reason) ?? Promise.resolve(false),
                'ui.friends.reported',
              )
            }
          />
        )}
        {menu === p.userId && confirm !== p.userId && reasons !== p.userId && (
          <span className="person-menu">
            {friend && (
              <button
                type="button"
                aria-disabled={busy}
                onClick={() => void act(() => api?.remove(p.userId) ?? Promise.resolve(false))}
              >
                {t('ui.friends.remove')}
              </button>
            )}
            <button type="button" aria-disabled={busy} onClick={() => setConfirm(p.userId)}>
              {t('ui.friends.block')}
            </button>
            <button
              type="button"
              aria-disabled={busy}
              onClick={() =>
                void act(
                  () => api?.report(p.userId, 'nick') ?? Promise.resolve(false),
                  'ui.friends.reported',
                )
              }
            >
              {t('ui.friends.report')}
            </button>
            <Button
              data-testid="report-more"
              aria-disabled={busy}
              onClick={() => setReasons(p.userId)}
            >
              {t('ui.report.more')}
            </Button>
          </span>
        )}
        {menu === p.userId && confirm === p.userId && (
          <span className="person-menu" role="group" data-testid="block-confirm">
            <span>
              {name === null
                ? t('ui.friends.blockConfirmNoNick')
                : t('ui.friends.blockConfirm', { nick: name })}
            </span>
            {/* Clarity audit r3 M22 (D447): whether they learn of it and how it is undone. */}
            <span className="block-note">{t('ui.friends.blockNote')}</span>
            <button
              type="button"
              aria-disabled={busy}
              onClick={() =>
                void act(() => api?.block(p.userId) ?? Promise.resolve(false), 'ui.friends.blocked')
              }
            >
              {t('ui.friends.block')}
            </button>
            <button type="button" onClick={() => setConfirm(null)}>
              {t('ui.friends.cancel')}
            </button>
          </span>
        )}
      </>
    );
  };

  /**
   * D314: «…» on an incoming request: block the sender (after the confirmation) or report the request. A block
   * cancels the request; after a report it waits for «Відхилити».
   */
  const requestMenu = (r: {
    id: string;
    fromUserId: string | null;
    nick: string;
    tag: number | null;
  }) => {
    const from = r.fromUserId;
    if (from === null) return null;
    const key = `req:${r.id}`;
    const name = withTag(r.nick, r.tag);
    return (
      <>
        <Button
          className="fr-more"
          data-testid="request-more"
          aria-expanded={menu === key}
          aria-label={
            name === null ? t('ui.friends.recentNoNick') : t('ui.react.player', { nick: name })
          }
          onClick={() => {
            setMenu((m) => (m === key ? null : key));
            setConfirm(null);
          }}
        >
          …
        </Button>
        {menu === key && confirm !== key && (
          <span className="person-menu">
            <Button aria-disabled={busy} onClick={() => setConfirm(key)}>
              {t('ui.friends.block')}
            </Button>
            <Button
              data-testid="report-request"
              aria-disabled={busy}
              onClick={() =>
                void act(
                  () => api?.report(from, 'request') ?? Promise.resolve(false),
                  'ui.friends.reported',
                )
              }
            >
              {t('ui.friends.reportRequest')}
            </Button>
          </span>
        )}
        {menu === key && confirm === key && (
          <span className="person-menu" role="group" data-testid="block-confirm">
            <span>
              {name === null
                ? t('ui.friends.blockConfirmNoNick')
                : t('ui.friends.blockConfirm', { nick: name })}
            </span>
            {/* Clarity audit r3 M22 (D447): whether they learn of it and how it is undone. */}
            <span className="block-note">{t('ui.friends.blockNote')}</span>
            <Button
              aria-disabled={busy}
              onClick={() =>
                void act(() => api?.block(from) ?? Promise.resolve(false), 'ui.friends.blocked')
              }
            >
              {t('ui.friends.block')}
            </Button>
            <Button onClick={() => setConfirm(null)}>{t('ui.friends.cancel')}</Button>
          </span>
        )}
      </>
    );
  };

  const status = (f: Friend): string | null => {
    switch (f.status.kind) {
      case 'online':
        return t('ui.friends.status.online');
      case 'inMatch':
        return t('ui.friends.status.inMatch', { n: f.status.minutes });
      case 'lastSeen':
        return f.status.days === 0
          ? t('ui.friends.status.today')
          : t('ui.friends.status.lastSeen', { n: f.status.days });
      case 'hidden':
        return null;
    }
  };

  const avatar = (nick: string, online = false) => (
    <span className="fr-av" data-online={online} aria-hidden="true">
      <span className="league-av" data-initials={initialsOf(nick)} />
    </span>
  );

  return (
    <main className="screen friends rl-page" data-testid="friends">
      <TopBar
        // The open tab names the screen: «Ліга» is not under the heading «Друзі» (round 2, u1 L5 / u2 M5).
        title={t(`ui.league.tab.${tab}`)}
        onBack={onBack}
        backLabel={t('ui.room.back')}
        backIcon={<Icon name="back" />}
      />
      <Tabs
        label={t('ui.friends.title')}
        items={[
          {
            id: 'friends',
            label: t('ui.league.tab.friends'),
            icon: <Icon name="people" size={20} />,
            testId: 'tab-friends',
          },
          {
            id: 'league',
            label: t('ui.league.tab.league'),
            icon: <Icon name="cup" size={20} />,
            testId: 'tab-league',
          },
        ]}
        value={tab}
        onChange={setTab}
        controls={panel}
        idPrefix={tabs}
      />
      <p role="status" className="meta fr-note" data-testid="friends-note">
        {note === null ? '' : t(note)}
      </p>
      {/* Re-audit u5 L3: the tabs name the panel they switch; `display: contents` keeps the page's gaps. */}
      <div role="tabpanel" id={panel} aria-labelledby={tabId(tabs, tab)} className="fr-tabpanel">
        {tab === 'league' && (
          <League fetchFn={fetchFn} {...(onLink === undefined ? {} : { onLink })} />
        )}
        {tab === 'friends' && view === 'loading' && <p role="status" className="meta" />}
        {tab === 'friends' && view === null && (
          <Banner tone="hint" role="alert" testId="friends-offline">
            {t('ui.hub.noConnection')}
          </Banner>
        )}
        {tab === 'friends' && view !== null && view !== 'loading' && (
          <>
            {linkedCode !== null && owner !== 'loading' && (
              <section className="fr-panel fr-link" data-testid="friend-link-card">
                {owner?.own === true ? (
                  <p className="meta">{t('ui.friends.linkOwn')}</p>
                ) : (
                  <>
                    <div className="fr-row">
                      {avatar(owner?.nick ?? '')}
                      <strong className="grow fr-nick" data-testid="friend-link-title">
                        {owner?.nick != null
                          ? t('ui.friends.linkFrom', { nick: withTag(owner.nick, owner.tag) })
                          : t('ui.friends.linkFromNoNick', { code: linkedCode })}
                      </strong>
                    </div>
                    {/* The friend-line under the form announces the answer; this copy is for the eyes. */}
                    {linkShown !== null && (
                      <p className="meta" aria-hidden="true" data-testid="friend-link-line">
                        {t(linkShown, { email: OPERATOR_EMAIL })}
                      </p>
                    )}
                    {!linkDone && !ownerIsFriend && (
                      <Button
                        className="fr-btn teal"
                        data-testid="friend-link-add"
                        aria-disabled={busy}
                        onClick={() => void send(linkedCode)}
                      >
                        {t('ui.people.addFriend')}
                      </Button>
                    )}
                  </>
                )}
              </section>
            )}
            {view.incoming.length > 0 && (
              <section
                aria-labelledby="incoming-h"
                className="fr-panel fr-incoming"
                data-testid="incoming"
              >
                <h2 id="incoming-h" className="fr-sec">
                  {t('ui.friends.incoming')}
                </h2>
                <ul className="fr-list">
                  {view.incoming.map((r) => (
                    <li key={r.id} className="fr-row">
                      {avatar(r.nick)}
                      <span className="grow fr-nick">{withTag(r.nick, r.tag)}</span>
                      <button
                        type="button"
                        className="fr-btn teal"
                        aria-disabled={busy}
                        onClick={() =>
                          void act(() => api?.decide(r.id, true) ?? Promise.resolve(false))
                        }
                      >
                        {t('ui.friends.accept')}
                      </button>
                      <button
                        type="button"
                        className="fr-btn"
                        aria-disabled={busy}
                        onClick={() =>
                          void act(() => api?.decide(r.id, false) ?? Promise.resolve(false))
                        }
                      >
                        {t('ui.friends.decline')}
                      </button>
                      {requestMenu(r)}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {view.friends.length === 0 ? (
              <div className="fr-panel fr-empty">
                <span className="fr-empty-icon" aria-hidden="true">
                  <Icon name="people" size={32} />
                </span>
                <p className="meta" data-testid="friends-empty">
                  {t('ui.friends.empty')}
                </p>
              </div>
            ) : (
              <ul className="fr-panel fr-list" data-testid="friend-list">
                {sortFriends(view.friends).map((f) => {
                  const s = status(f);
                  return (
                    <li key={f.userId} className="fr-row friend-row" data-testid="friend">
                      {avatar(f.nick, f.status.kind === 'online')}
                      <span className="grow">
                        <strong className="fr-nick">{withTag(f.nick, f.tag)}</strong>
                        {s !== null && (
                          <span className="meta" data-status={f.status.kind}>
                            {s}
                          </span>
                        )}
                      </span>
                      {f.watch !== undefined && (
                        <Button
                          className="fr-btn teal"
                          aria-haspopup="dialog"
                          aria-label={t('ui.watch.openA11y', { nick: f.nick })}
                          aria-busy={watch.busy || undefined}
                          data-testid="watch-friend"
                          onClick={() => f.watch !== undefined && watch.open(f.watch)}
                        >
                          {t('ui.watch.open')}
                        </Button>
                      )}
                      {onInvite !== undefined && f.status.kind !== 'inMatch' && (
                        <button
                          type="button"
                          className="fr-btn teal"
                          data-testid="invite-friend"
                          onClick={() => onInvite(f.userId, f.nick)}
                        >
                          {t('ui.friends.invite')}
                        </button>
                      )}
                      {personMenu(f, true)}
                    </li>
                  );
                })}
              </ul>
            )}
            <section
              aria-labelledby="add-h"
              className="fr-panel friends-add"
              data-testid="friends-add"
            >
              <h2 id="add-h" className="fr-sec">
                {t('ui.friends.add')}
              </h2>
              {/* Clarity audit r3 M14 (D446): the field for a friend's code and the answer come first, above this
                  user's own code, so neither sits under the bottom bar on a phone. */}
              <form onSubmit={(e) => void submit(e)} className="code-form">
                <label className="fr-field">
                  <span className="fr-code-label">{t('ui.friends.friendCode')}</span>
                  <input
                    data-testid="friend-code"
                    className="fr-input num"
                    value={code}
                    maxLength={8}
                    autoCapitalize="characters"
                    autoComplete="off"
                    aria-describedby="friend-line friend-room-code"
                    onChange={(e) => {
                      setCode(e.currentTarget.value);
                      setLine(null);
                    }}
                  />
                </label>
                <button type="submit" className="fr-btn teal fr-submit" aria-disabled={busy}>
                  {t('ui.friends.add')}
                </button>
              </form>
              <p id="friend-line" role="status" className="meta" data-testid="friend-line">
                {line === null ? '' : t(line, { email: OPERATOR_EMAIL })}
              </p>
              {/* З1041: a room code looks the same; nobody but the player knows which one this is. */}
              {lineOfCode && line === 'ui.friends.err.notFound' && (
                <p
                  id="friend-room-code"
                  role="status"
                  className="meta"
                  data-testid="friend-room-code"
                >
                  {t('ui.friends.err.maybeRoomCode')}
                </p>
              )}
              <div className="fr-code">
                <span className="fr-code-label">{t('ui.friends.myCode')}</span>
                <strong className="fr-code-value num" data-testid="my-code">
                  {view.code}
                </strong>
                {/* Menus clarity audit r1 H2: this code adds a friend; a game is joined by a room code. */}
                <span className="fr-code-hint">{t('ui.friends.myCodeHint')}</span>
                {codeConfirm && (
                  <span className="person-menu" role="group" data-testid="change-code-confirm">
                    <span>{t('ui.friends.changeCodeConfirm')}</span>
                    <Button aria-disabled={busy} onClick={() => void newCode()}>
                      {t('ui.friends.changeCode')}
                    </Button>
                    <Button onClick={() => setCodeConfirm(false)}>{t('ui.friends.cancel')}</Button>
                  </span>
                )}
                <span className="fr-code-actions">
                  <button
                    type="button"
                    className="fr-btn"
                    onClick={() => void copyText(view.code).then(setCopied)}
                  >
                    <Icon name={copied ? 'check' : 'copy'} size={18} />
                    {copied ? t('ui.friends.copied') : t('ui.friends.copy')}
                  </button>
                  {/* Scenario audit r1 group 4 M4: without the share sheet (a desktop) only six letters went to the
                      clipboard; the `/f/` link can be copied too and opens «Додати» with the code filled. */}
                  {typeof navigator.share !== 'function' && (
                    <Button
                      className="fr-btn"
                      data-testid="copy-friend-link"
                      onClick={() =>
                        void copyText(`${siteOrigin()}/f/${view.code}`).then(setLinkCopied)
                      }
                    >
                      <Icon name={linkCopied ? 'check' : 'share'} size={18} />
                      {linkCopied ? t('ui.friends.copied') : t('ui.friends.copyLink')}
                    </Button>
                  )}
                  {typeof navigator.share === 'function' && (
                    <button
                      type="button"
                      className="fr-btn"
                      onClick={() =>
                        void navigator
                          .share({ url: `${siteOrigin()}/f/${view.code}` })
                          .catch(() => {})
                      }
                    >
                      <Icon name="share" size={18} />
                      {t('ui.friends.share')}
                    </button>
                  )}
                  {!codeConfirm && (
                    <Button
                      className="fr-btn"
                      data-testid="change-code"
                      onClick={() => setCodeConfirm(true)}
                    >
                      {t('ui.friends.changeCode')}
                    </Button>
                  )}
                </span>
              </div>
              {view.requestsFrom !== null && (
                <Select<RequestsFrom>
                  label={t('ui.friends.requestsFrom')}
                  testId="requests-from"
                  value={view.requestsFrom}
                  disabled={busy}
                  options={(['all', 'played', 'off'] as const).map((v) => ({
                    value: v,
                    label: t(`ui.friends.requestsFrom.${v}`),
                  }))}
                  onChange={(v) =>
                    void act(() => api?.setRequestsFrom(v) ?? Promise.resolve(false))
                  }
                />
              )}
              {recent.length > 0 && (
                <>
                  <h3 className="fr-sec">{t('ui.friends.recent')}</h3>
                  <ul className="fr-list" data-testid="recent">
                    {recent.map((p) => (
                      <li key={p.userId} className="fr-row friend-row" data-testid="recent-player">
                        {avatar(p.nick ?? '')}
                        <span className="grow fr-nick">
                          {p.nick === null ? t('ui.friends.recentNoNick') : withTag(p.nick, p.tag)}
                        </span>
                        {p.matchId !== null && (
                          <button
                            type="button"
                            className="fr-btn"
                            aria-disabled={busy}
                            onClick={() => void addRecent(p.userId, p.matchId)}
                          >
                            {t('ui.friends.add')}
                          </button>
                        )}
                        {personMenu(p, false)}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
            {view.blocked.length > 0 && (
              <section
                aria-labelledby="blocked-h"
                className="fr-panel fr-blocked"
                data-testid="blocked"
              >
                <h2 id="blocked-h" className="fr-sec">
                  {t('ui.friends.blockedList')}
                </h2>
                <ul className="fr-list">
                  {view.blocked.map((b) => (
                    <li key={b.userId} className="fr-row friend-row" data-testid="blocked-player">
                      {avatar(b.nick ?? t('ui.friends.blockedNoNick'))}
                      <strong className="grow fr-nick">
                        {b.nick === null ? t('ui.friends.blockedNoNick') : withTag(b.nick, b.tag)}
                      </strong>
                      <Button
                        data-testid="unblock"
                        aria-disabled={busy}
                        onClick={() =>
                          void act(
                            () => api?.unblock(b.userId) ?? Promise.resolve(false),
                            'ui.friends.unblocked',
                          )
                        }
                      >
                        {t('ui.friends.unblock')}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
      {watch.screen}
    </main>
  );
}
