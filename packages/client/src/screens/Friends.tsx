/**
 * «Друзі» from the hub (UX v2 §4.1, issue 116 decision 2, issue 110): incoming requests on top with «Прийняти» /
 * «Відхилити», friend rows with the status as text (online first), «Видалити з друзів» behind «…», the empty state,
 * and «Додати»: my code with copy / share, and a friend's code with the error lines of UX v2 §4.1.
 * «Ліга», recent players, block and report and room invites come in later parts. «Назад» and Esc go to the hub.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { FriendsApi, sortFriends, type Friend, type FriendsView } from '../net/friends.ts';
import { normaliseCode } from '../net/connection.ts';
import { Button } from '../ui/index.ts';
import { League } from './League.tsx';

export interface FriendsProps {
  readonly onBack: () => void;
  /** A `/f/{code}` link fills the friend's code (issue 116 decision 1). */
  readonly code?: string | null;
  readonly fetchFn?: typeof fetch;
}

const REFUSAL_TEXT: Record<string, MessageKey> = {
  ownCode: 'ui.friends.err.ownCode',
  notFound: 'ui.friends.err.notFound',
  notShared: 'ui.friends.err.notFound',
  alreadyFriends: 'ui.friends.err.alreadyFriends',
  requestOpen: 'ui.friends.err.requestOpen',
  limit: 'ui.friends.err.limit',
  rate: 'ui.friends.err.rate',
  failed: 'ui.hub.noConnection',
};

const withTag = (nick: string, tag: number | null): string =>
  tag === null ? nick : `${nick} #${String(tag).padStart(4, '0')}`;

export function Friends({ onBack, code: linked = null, fetchFn = fetch }: FriendsProps) {
  const { t } = useI18n();
  const [api, setApi] = useState<FriendsApi | null>(null);
  const [view, setView] = useState<FriendsView | null | 'loading'>('loading');
  const [code, setCode] = useState(linked ?? '');
  const [line, setLine] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<'friends' | 'league'>('friends');

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  useEffect(() => {
    let live = true;
    void TOKENS.get().then(async (token) => {
      const a = token === null ? null : new FriendsApi(ENDPOINT, token, fetchFn);
      const v = a === null ? null : await a.load();
      if (!live) return;
      setApi(a);
      setView(v);
    });
    return () => {
      live = false;
    };
  }, [fetchFn]);

  const reload = useCallback(async (): Promise<void> => {
    if (api === null) return;
    const v = await api.load();
    if (v !== null) setView(v);
  }, [api]);

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (api === null || busy) return;
    const normal = normaliseCode(code);
    if (normal === null) {
      setLine('ui.friends.err.notFound');
      return;
    }
    setBusy(true);
    const result = await api.requestByCode(normal, linked !== null ? 'link' : 'code');
    setBusy(false);
    if ('ok' in result) {
      setLine(result.ok === 'sent' ? 'ui.friends.sent' : 'ui.friends.added');
      setCode('');
      await reload();
    } else setLine(REFUSAL_TEXT[result.refused] ?? 'ui.hub.noConnection');
  };

  const act = async (run: () => Promise<boolean>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    const ok = await run();
    setBusy(false);
    setMenu(null);
    if (ok) await reload();
    else setLine('ui.hub.noConnection');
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

  return (
    <main className="screen friends" data-testid="friends">
      <header className="settings-head">
        <Button variant="text" onClick={onBack}>
          {t('ui.room.back')}
        </Button>
        <h1>{t('ui.friends.title')}</h1>
      </header>
      <div className="rl-sheettabs" role="tablist" aria-label={t('ui.friends.title')}>
        {(['friends', 'league'] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === tab}
            data-testid={`tab-${id}`}
            onClick={() => setTab(id)}
          >
            {t(id === 'friends' ? 'ui.league.tab.friends' : 'ui.league.tab.league')}
          </button>
        ))}
      </div>
      {tab === 'league' && <League fetchFn={fetchFn} />}
      {tab === 'friends' && view === 'loading' && <p role="status" className="meta" />}
      {tab === 'friends' && view === null && (
        <p role="alert" className="notice" data-testid="friends-offline">
          {t('ui.hub.noConnection')}
        </p>
      )}
      {tab === 'friends' && view !== null && view !== 'loading' && (
        <>
          {view.incoming.length > 0 && (
            <section aria-labelledby="incoming-h" data-testid="incoming">
              <h2 id="incoming-h">{t('ui.friends.incoming')}</h2>
              <ul className="ach-list">
                {view.incoming.map((r) => (
                  <li key={r.id} className="rl-row">
                    <span className="grow">{withTag(r.nick, r.tag)}</span>
                    <button
                      type="button"
                      aria-disabled={busy}
                      onClick={() =>
                        void act(() => api?.decide(r.id, true) ?? Promise.resolve(false))
                      }
                    >
                      {t('ui.friends.accept')}
                    </button>
                    <button
                      type="button"
                      aria-disabled={busy}
                      onClick={() =>
                        void act(() => api?.decide(r.id, false) ?? Promise.resolve(false))
                      }
                    >
                      {t('ui.friends.decline')}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {view.friends.length === 0 ? (
            <p className="meta" data-testid="friends-empty">
              {t('ui.friends.empty')}
            </p>
          ) : (
            <ul className="ach-list" data-testid="friend-list">
              {sortFriends(view.friends).map((f) => {
                const s = status(f);
                return (
                  <li key={f.userId} className="rl-row friend-row" data-testid="friend">
                    <span className="grow">
                      <strong>{withTag(f.nick, f.tag)}</strong>
                      {s !== null && <span className="meta">{s}</span>}
                    </span>
                    <button
                      type="button"
                      aria-expanded={menu === f.userId}
                      aria-label={`${withTag(f.nick, f.tag)} · ${t('ui.friends.remove')}`}
                      onClick={() => setMenu((m) => (m === f.userId ? null : f.userId))}
                    >
                      …
                    </button>
                    {menu === f.userId && (
                      <button
                        type="button"
                        aria-disabled={busy}
                        onClick={() =>
                          void act(() => api?.remove(f.userId) ?? Promise.resolve(false))
                        }
                      >
                        {t('ui.friends.remove')}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <section aria-labelledby="add-h" className="friends-add" data-testid="friends-add">
            <h2 id="add-h">{t('ui.friends.add')}</h2>
            <p>
              {t('ui.friends.myCode')}: <strong data-testid="my-code">{view.code}</strong>
            </p>
            <div className="card-actions">
              <button
                type="button"
                onClick={() =>
                  void navigator.clipboard?.writeText(view.code).then(
                    () => setCopied(true),
                    () => setCopied(false),
                  )
                }
              >
                {copied ? t('ui.friends.copied') : t('ui.friends.copy')}
              </button>
              {typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={() =>
                    void navigator
                      .share({ url: `${location.origin}/f/${view.code}` })
                      .catch(() => {})
                  }
                >
                  {t('ui.friends.share')}
                </button>
              )}
            </div>
            <form onSubmit={(e) => void submit(e)} className="code-form">
              <label>
                {t('ui.friends.friendCode')}{' '}
                <input
                  data-testid="friend-code"
                  value={code}
                  maxLength={8}
                  autoCapitalize="characters"
                  autoComplete="off"
                  aria-describedby="friend-line"
                  onChange={(e) => {
                    setCode(e.currentTarget.value);
                    setLine(null);
                  }}
                />
              </label>
              <button type="submit" aria-disabled={busy}>
                {t('ui.friends.add')}
              </button>
            </form>
            <p id="friend-line" role="status" data-testid="friend-line">
              {line === null ? '' : t(line)}
            </p>
          </section>
        </>
      )}
    </main>
  );
}
