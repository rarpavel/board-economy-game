/**
 * What a push becomes on screen (issue 120 decision 5 and the «Payload carries no text» note). The server sends
 * `{ kind, nick, url }` only; the service worker words it with texts the app stored in its own language on this
 * device (`PushTexts`, texts-v1 §4.55). Shared by the service worker and the page, so it imports nothing.
 */
export const PUSH_KINDS = ['friendInvite', 'rematch', 'weekly'] as const;
export type PushKind = (typeof PUSH_KINDS)[number];

export interface PushPayload {
  readonly kind: PushKind;
  /** The friend's nick; null for a 13–17 friend (D191) and for the weekly summary. */
  readonly nick: string | null;
  /** An app path to open on click. */
  readonly url: string;
}

/** Templates in the app's language; `{nick}` is filled by the service worker. */
export interface PushTexts {
  readonly friendInvite: string;
  readonly friendInviteNoNick: string;
  readonly rematch: string;
  readonly rematchNoNick: string;
  readonly weekly: string;
}

export interface Notice {
  readonly title: string;
  readonly body: string;
  readonly url: string;
  /** One notice per kind on screen: a newer push of the same kind replaces the older one. */
  readonly tag: PushKind;
}

export const NOTICE_TITLE = 'Rollisle';
export const NICK = '{nick}';

/** Only a path of this app (`/r/…`, `/c/…`, `/`): never another origin or a protocol-relative URL. */
function appPath(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 512) return null;
  return /^\/(?![/\\])[A-Za-z0-9/_\-.?=&%]*$/.test(v) ? v : null;
}

export function parsePushPayload(data: unknown): PushPayload | null {
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  const kind = PUSH_KINDS.find((k) => k === d['kind']);
  const url = appPath(d['url']);
  if (kind === undefined || url === null) return null;
  const nick =
    typeof d['nick'] === 'string' && d['nick'].length > 0 ? d['nick'].slice(0, 32) : null;
  return { kind, nick, url };
}

export function parsePushTexts(data: unknown): PushTexts | null {
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  const keys = [
    'friendInvite',
    'friendInviteNoNick',
    'rematch',
    'rematchNoNick',
    'weekly',
  ] as const;
  if (!keys.every((k) => typeof d[k] === 'string')) return null;
  return {
    friendInvite: d['friendInvite'] as string,
    friendInviteNoNick: d['friendInviteNoNick'] as string,
    rematch: d['rematch'] as string,
    rematchNoNick: d['rematchNoNick'] as string,
    weekly: d['weekly'] as string,
  };
}

/** `texts` null (the app never stored them on this device) → the bare title; a push must still show something. */
export function noticeOf(p: PushPayload, texts: PushTexts | null): Notice {
  const fill = (withNick: string, noNick: string): string =>
    p.nick === null ? noNick : withNick.replace(NICK, () => p.nick ?? '');
  const body =
    texts === null
      ? ''
      : p.kind === 'friendInvite'
        ? fill(texts.friendInvite, texts.friendInviteNoNick)
        : p.kind === 'rematch'
          ? fill(texts.rematch, texts.rematchNoNick)
          : texts.weekly;
  return { title: NOTICE_TITLE, body, url: p.url, tag: p.kind };
}

/** Where the page keeps `PushTexts` for the service worker (Cache Storage: both can read it, the worker has no localStorage). */
export const TEXTS_CACHE = 'rl-push';
export const TEXTS_URL = '/__rl/push-texts.json';
