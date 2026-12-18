import { describe, expect, it, vi } from 'vitest';
import { escapeHtml, invitePage, localeOf, ogText, parsePreview, previewPath } from './og.ts';

const INDEX =
  '<!doctype html>\n<html>\n  <head>\n    <title>Rollisle</title>\n  </head>\n  <body></body>\n</html>';

function env(index = INDEX) {
  return {
    ASSETS: { fetch: vi.fn(async () => new Response(index, { headers: { 'X-Asset': '1' } })) },
    SERVER_URL: 'https://srv',
  };
}

const page = (path: string, lang = 'uk-UA,uk;q=0.9'): Request =>
  new Request(`https://app.example${path}`, { headers: { 'Accept-Language': lang } });

describe('invite OG preview (#99 decision 2)', () => {
  it('maps page paths to the server preview', () => {
    expect(previewPath('/r/ABCD34', '?i=AbCd123456')).toBe('/api/invites/AbCd123456/preview');
    expect(previewPath('/r/abcd34', '')).toBe('/api/rooms/ABCD34/preview');
    expect(previewPath('/c/AbCd123456', '')).toBe('/api/invites/AbCd123456/preview');
    expect(previewPath('/r/ABCD34', '?i=../x')).toBe('/api/rooms/ABCD34/preview');
    expect(previewPath('/r/../../api', '')).toBeNull();
    expect(previewPath('/c/short', '')).toBeNull();
    expect(previewPath('/', '')).toBeNull();
  });

  it('accepts only the preview shape', () => {
    expect(parsePreview({ nick: 'Ліс 1234', skin: 'skin.ua', taken: 1, seats: 4 })).toEqual({
      nick: 'Ліс 1234',
      skin: 'skin.ua',
      taken: 1,
      seats: 4,
    });
    expect(parsePreview({ nick: null, skin: 'skin.ua', taken: 1, seats: 4 })?.nick).toBeNull();
    expect(parsePreview({ nick: 5, skin: 'skin.ua', taken: 1, seats: 4 })).toBeNull();
    expect(parsePreview({ nick: 'a', skin: 'skin.ua', taken: 1.5, seats: 4 })).toBeNull();
    expect(parsePreview(null)).toBeNull();
  });

  it('title with the host nick, without it for a minor host, generic when expired', () => {
    expect(ogText({ nick: 'Ліс 1234', skin: 'skin.ua', taken: 1, seats: 4 }, 'uk')).toEqual({
      title: 'Ліс 1234 кличе грати в Rollisle',
      desc: 'Скін «Україна» · вільних місць: 3 з 4',
    });
    expect(ogText({ nick: null, skin: 'skin.ua', taken: 4, seats: 4 }, 'en')).toEqual({
      title: "You're invited to play Rollisle",
      desc: 'Skin "Ukraine" · free seats: 0 of 4',
    });
    expect(ogText(null, 'uk').desc).toBe('Запрошення вже не діє. Створи свою кімнату');
  });

  it('language from Accept-Language', () => {
    expect(localeOf('en-US,en;q=0.9')).toBe('en');
    expect(localeOf('uk')).toBe('uk');
    expect(localeOf(null)).toBe('uk');
  });

  it('serves the index with escaped tags for a live invite', async () => {
    const e = env();
    const fetchFn = vi.fn<typeof fetch>(async () =>
      Response.json({ nick: '<b>"x"</b>', skin: 'skin.ua', taken: 2, seats: 4 }),
    );
    const res = await invitePage(page('/r/ABCD34?i=AbCd123456'), e, fetchFn);
    expect(fetchFn.mock.calls[0]?.[0]).toBe('https://srv/api/invites/AbCd123456/preview');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    const html = await res.text();
    expect(html).toContain(
      `<meta property="og:title" content="${escapeHtml('<b>"x"</b>')} кличе грати в Rollisle" />`,
    );
    expect(html).not.toContain('<b>');
    expect(html).toContain('twitter:card');
    expect(html.indexOf('og:title')).toBeLessThan(html.indexOf('</head>'));
  });

  it('an unknown or expired invite, or a server that does not answer, still gets a page', async () => {
    const gone = vi.fn(async () => new Response(null, { status: 404 }));
    const res = await invitePage(page('/r/ABCD34?i=AbCd123456', 'en'), env(), gone);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('This invite has expired. Start your own room');
    const down = vi.fn(async () => Promise.reject(new Error('down')));
    const res2 = await invitePage(page('/c/AbCd123456'), env(), down);
    expect(res2.status).toBe(200);
    expect(await res2.text()).toContain('og:description');
  });
});
