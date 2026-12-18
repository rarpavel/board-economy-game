/**
 * OG preview of invite links (#99 decision 2, D186): the Cloudflare Pages Function at `/r/*` and `/c/*` asks the game
 * server for the invite's preview and serves the client's index.html with `og:*` and `twitter:*` tags in its head.
 * An unknown or expired invite gets the generic preview, never a 404 page (crawlers keep the first answer). The
 * player's own browser runs the same index, so the app opens as usual.
 */
import { createTranslator, detectLocale, type Locale } from '../i18n/i18n.ts';
import { uk, type MessageKey } from '../i18n/uk.ts';

/** What `GET /api/invites/{id}/preview` and `/api/rooms/{code}/preview` answer (server PR 287). */
export interface InvitePreview {
  /** Null for a host aged 13–17 (D191). */
  readonly nick: string | null;
  readonly skin: string;
  readonly taken: number;
  readonly seats: number;
}

const INVITE_ID = /^[0-9A-Za-z]{10}$/;
const CODE = /^[0-9A-Za-z]{6}$/;

/** The server path of the preview for a page path, or null when the page is not an invite. */
export function previewPath(pathname: string, search: string): string | null {
  const id = new URLSearchParams(search).get('i');
  const room = /^\/r\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (room !== undefined) {
    if (id !== null && INVITE_ID.test(id)) return `/api/invites/${id}/preview`;
    return CODE.test(room) ? `/api/rooms/${room.toUpperCase()}/preview` : null;
  }
  const call = /^\/c\/([^/]+)\/?$/.exec(pathname)?.[1];
  return call !== undefined && INVITE_ID.test(call) ? `/api/invites/${call}/preview` : null;
}

export function parsePreview(body: unknown): InvitePreview | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  const nick = b['nick'];
  const { skin, taken, seats } = b;
  if (nick !== null && (typeof nick !== 'string' || nick === '')) return null;
  if (typeof skin !== 'string' || !Number.isInteger(taken) || !Number.isInteger(seats)) return null;
  return { nick, skin, taken: taken as number, seats: seats as number };
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Attribute and text safe: the nick is the host's own text. */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

export function skinName(t: ReturnType<typeof createTranslator>, skin: string): string {
  const key = `invite.og.skin.${skin.replace(/^skin\./, '')}`;
  return key in uk ? t(key as MessageKey) : skin;
}

/** Title and description of the card. */
export function ogText(
  preview: InvitePreview | null,
  locale: Locale,
): { title: string; desc: string } {
  const t = createTranslator(locale);
  if (preview === null) return { title: t('invite.og.titleNoNick'), desc: t('invite.og.expired') };
  return {
    title:
      preview.nick === null
        ? t('invite.og.titleNoNick')
        : t('invite.og.title', { nick: preview.nick }),
    desc: t('invite.og.desc', {
      skin: skinName(t, preview.skin),
      free: Math.max(0, preview.seats - preview.taken),
      seats: preview.seats,
    }),
  };
}

export function ogTags(text: { title: string; desc: string }, pageUrl: string): string {
  const title = escapeHtml(text.title);
  const desc = escapeHtml(text.desc);
  // No og:image until the skin packs carry og.webp (art, issues 85–87): the summary card needs none.
  return [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Rollisle" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${desc}" />`,
    `<meta property="og:url" content="${escapeHtml(pageUrl)}" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${desc}" />`,
  ].join('\n    ');
}

/** The index with the tags before `</head>`; an index without a head is returned unchanged. */
export function injectHead(html: string, tags: string): string {
  const at = html.indexOf('</head>');
  return at < 0 ? html : `${html.slice(0, at)}    ${tags}\n  ${html.slice(at)}`;
}

export function localeOf(acceptLanguage: string | null): Locale {
  const langs = (acceptLanguage ?? '')
    .split(',')
    .map((part) => part.split(';')[0]?.trim() ?? '')
    .filter((l) => l !== '');
  return detectLocale(langs);
}

export interface PagesEnv {
  readonly ASSETS: { fetch(input: Request | string | URL): Promise<Response> };
  /** Game server origin; the deploy default when unset. */
  readonly SERVER_URL?: string;
}

/** Same default as scripts/deploy-client.sh. */
export const DEFAULT_SERVER_URL = 'https://rollisle-server.fly.dev';
/** A preview lookup must not hold the page. */
const PREVIEW_TIMEOUT_MS = 2000;

async function fetchPreview(
  server: string,
  path: string,
  fetchFn: typeof fetch,
): Promise<InvitePreview | null> {
  try {
    const res = await fetchFn(`${server}${path}`, {
      signal: AbortSignal.timeout(PREVIEW_TIMEOUT_MS),
      headers: { Accept: 'application/json' },
    });
    return res.ok ? parsePreview(await res.json()) : null;
  } catch {
    return null;
  }
}

/** The Pages Function body for `/r/*` and `/c/*`. */
export async function invitePage(
  request: Request,
  env: PagesEnv,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  const url = new URL(request.url);
  const index = await env.ASSETS.fetch(new URL('/', url));
  if (!index.ok) return index;
  const html = await index.text();
  const path = previewPath(url.pathname, url.search);
  const preview =
    path === null ? null : await fetchPreview(env.SERVER_URL ?? DEFAULT_SERVER_URL, path, fetchFn);
  const text = ogText(preview, localeOf(request.headers.get('Accept-Language')));
  const headers = new Headers(index.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  // Seats fill up: a crawler may keep its copy, browsers and edges should not for long.
  headers.set('Cache-Control', 'public, max-age=60');
  headers.delete('Content-Length');
  return new Response(injectHead(html, ogTags(text, url.href)), { status: 200, headers });
}
