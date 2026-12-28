/**
 * Hub tile «Зіграти ще раз разом» (spec §25 З730, texts §4.325): one tap opens a room as big as the last match with
 * friends and invites those of them the server names. The list is asked again at the tap: if one of them has already
 * opened a room and called this player, the tap joins that room instead of opening another.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { FriendsApi, type Company } from '../net/friends.ts';
import { Button, Icon } from '../ui/index.ts';

export interface CompanyTileProps {
  readonly onGather: (seats: number, friends: Company['friends']) => void;
  /** Joins the room by its code, as the hub inbox does. */
  readonly onJoin: (code: string) => void;
  readonly busy?: boolean;
  readonly hidden?: boolean;
  readonly fetchFn?: typeof fetch;
}

const apiOf = async (fetchFn: typeof fetch): Promise<FriendsApi | null> => {
  const token = await TOKENS.get();
  return token === null ? null : new FriendsApi(ENDPOINT, token, fetchFn);
};

export function CompanyTile({
  onGather,
  onJoin,
  busy = false,
  hidden = false,
  fetchFn = fetch,
}: CompanyTileProps) {
  const { t } = useI18n();
  const id = useId();
  const [company, setCompany] = useState<Company | null>(null);
  const [asking, setAsking] = useState(false);

  /** False once the hub is left, another way in has started or the tile is hidden: a late answer then does nothing. */
  const open = useRef(false);
  useEffect(() => {
    open.current = !busy && !hidden;
    return () => {
      open.current = false;
    };
  }, [busy, hidden]);

  // Asked again when the page or the network comes back: someone may have started a match, or be free again.
  useEffect(() => {
    if (hidden) return;
    let live = true;
    const load = async (): Promise<void> => {
      if (document.visibilityState !== 'visible') return;
      const c = await (await apiOf(fetchFn))?.company();
      if (live && c !== undefined && c !== 'failed') setCompany(c);
    };
    const onShow = (): void => void load();
    onShow();
    window.addEventListener('online', onShow);
    document.addEventListener('visibilitychange', onShow);
    return () => {
      live = false;
      window.removeEventListener('online', onShow);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [fetchFn, hidden]);

  if (hidden || company === null) return null;

  const gather = async (): Promise<void> => {
    const api = await apiOf(fetchFn);
    const now = (await api?.company()) ?? null;
    if (!open.current) return;
    // No answer: the room itself will say what is wrong with the connection.
    if (now === 'failed') return onGather(company.seats, company.friends);
    // Nobody can be called any more: the tile goes, and no empty room opens.
    setCompany(now);
    if (now === null) return;
    if (now.invite !== null) {
      const code = (await api?.acceptInvite(now.invite)) ?? null;
      if (!open.current) return;
      if (code !== null) return onJoin(code);
    }
    // Only those the tile named when it was tapped; if none of them is left, it now names the others.
    const named = new Set(company.friends.map((f) => f.userId));
    const friends = now.friends.filter((f) => named.has(f.userId));
    if (friends.length > 0) onGather(now.seats, friends);
  };
  const nicks = company.friends.map((f) => f.nick).join(', ');
  return (
    <Button
      className="hub-tile hub-company"
      data-testid="hub-company"
      aria-labelledby={`${id}-t`}
      aria-describedby={`${id}-d`}
      aria-disabled={busy || asking}
      onClick={() => {
        if (busy || asking) return;
        setAsking(true);
        void gather().finally(() => setAsking(false));
      }}
    >
      <span className="hub-tile-icon teal" aria-hidden="true">
        <Icon name="people" />
      </span>
      <span className="hub-tile-text">
        <span id={`${id}-t`} className="hub-tile-title">
          {t('ui.hub.company')}
        </span>
        <span id={`${id}-d`} className="hub-tile-desc">
          {t('ui.hub.companyWho', { nicks })}
        </span>
      </span>
    </Button>
  );
}
