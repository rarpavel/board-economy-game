/**
 * Nick step of onboarding (spec #94 decision 5; D31, D173): `POST /api/profile/nick` with `{ reroll: true }` draws a
 * new generated nick, with `{ nick }` sets a typed one (1–16 characters after trim and collapsing spaces; letters,
 * digits, space, hyphen, apostrophe; not on the #69 denylist, not our names or a staff role). Answers `200 { nick }`, `400 { error: 'invalid' |
 * 'denied' }`, `403 { error: 'locked', until }` (D313: moderation fixed the nick), `401`, `429 { retryAfterMs }`. 20 requests per hour per user, valid or not (#70 storage).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isDeleting } from '../accounts/deleting.ts';
import { z } from 'zod';
import { metrics } from '../metrics.ts';
import { readBody, send } from '../profile.ts';
import type { RateLimitStore } from '../rate-limit.ts';
import type { GameAuth } from './auth.ts';
import { generateNick, MAX_NICK_LENGTH, nickLocale, readDenylistEntries } from './nick.ts';

export const PROFILE_NICK_PATH = '/api/profile/nick';
export const NICK_CHANGES = { windowMs: 60 * 60_000, max: 20 } as const;

const Body = z.union([
  z.strictObject({ reroll: z.literal(true) }),
  z.strictObject({ nick: z.string().max(200) }),
]);

/** Cyrillic letters that look like Latin ones fold to the Latin letter, on both sides of the comparison. */
const LOOKALIKES: Readonly<Record<string, string>> = {
  а: 'a',
  в: 'b',
  е: 'e',
  ё: 'e',
  є: 'e',
  к: 'k',
  м: 'm',
  н: 'h',
  о: 'o',
  р: 'p',
  с: 'c',
  т: 't',
  у: 'y',
  х: 'x',
  і: 'i',
  ї: 'i',
};

/** NFKC, lowercase, letters and digits only, look-alikes folded: «Б-л_я», «ｘуй» and «xуй» compare as the entry. */
function fold(s: string): string {
  return [
    ...s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, ''),
  ]
    .map((c) => LOOKALIKES[c] ?? c)
    .join('');
}

/**
 * Safety audit r1 H1 (D312): digits written for letters (`0` for o, `3` for e…) and stretched letters («fuuuck»).
 * `1` reads as i and as l, so both spellings are tried; in a word with Cyrillic letters the Cyrillic look-alike is
 * used. Only a run of one or two digits followed by a letter is read as letters, so a number after a name («Kevin
 * 1994», «Josh17», «Медуза 1117») stays a number.
 */
const LEET: Readonly<Record<string, string>> = {
  '0': 'o',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '6': 'b',
  '7': 't',
  '8': 'b',
  '9': 'g',
};
const CYR_LEET: Readonly<Record<string, string>> = {
  '0': 'o',
  '3': 'з',
  '4': 'ч',
  '6': 'б',
  // D355: «бл9дь».
  '9': 'я',
};
const CYRILLIC = /\p{Script=Cyrillic}/u;
const LETTER_DIGITS = /(?<!\p{N})\p{N}{1,2}(?=\p{L})/gu;
const squeeze = (s: string): string => s.replace(/(.)\1+/gu, '$1');
function leetWord(folded: string, one: 'i' | 'l'): string {
  const map = CYRILLIC.test(folded) ? { ...LEET, ...CYR_LEET } : LEET;
  return folded.replace(LETTER_DIGITS, (run) =>
    [...run].map((c) => (c === '1' ? one : (map[c] ?? c))).join(''),
  );
}
/** One folded word as written and with its letter-digits read as letters. */
const wordVariants = (folded: string): string[] => [
  ...new Set([folded, leetWord(folded, 'i'), leetWord(folded, 'l')]),
];
/** Every digit read as a letter: only for our own names, which no ordinary nick contains. */
function nameVariants(folded: string): string[] {
  const base = [...folded].map((c) => LEET[c] ?? c).join('');
  return [...new Set([folded, base.replaceAll('1', 'i'), base.replaceAll('1', 'l')])];
}
/** Our names also with i and l swapped («RoIIisle»): one letter stands for both. */
const nameForm = (s: string): string => squeeze(s.replaceAll('i', 'l'));

const ENTRIES = readDenylistEntries();
const DENIED_NUMBERS = ENTRIES.filter((e) => /^\d{4}$/.test(e.entry)).map((e) => e.entry);
const DENIED_WORDS = ENTRIES.filter((e) => !/^\d+$/.test(e.entry)).map((e) => ({
  word: squeeze(fold(e.entry)),
  wholeWord: e.wholeWord,
}));

/** Our names: no nick may contain them (a player passing as the game or the studio). */
const RESERVED_NAMES = ['rollisle', 'ralevio'].map((w) => nameForm(fold(w)));
/** D355: our name in Cyrillic without the final «е» («Роллісл»): as the start of a word only, so «Карол Сліпий» passes. */
const CYRILLIC_NAME_STEM = nameForm(fold('rollisl'));
/** Our names written in Cyrillic («Ролліслe»): read letter by letter as Latin before the name check. */
const TRANSLIT: Readonly<Record<string, string>> = {
  а: 'a',
  в: 'v',
  е: 'e',
  є: 'e',
  и: 'i',
  і: 'i',
  ї: 'i',
  л: 'l',
  о: 'o',
  р: 'r',
  с: 's',
};
const translit = (s: string): string =>
  fold([...s.normalize('NFKC').toLowerCase()].map((c) => TRANSLIT[c] ?? c).join(''));
/**
 * Staff roles and what the game itself shows: refused as any word of the nick, digits aside («Admin Team»,
 * «Модератор гри», «Бот 3»), not inside other words («Admiral», «Supporter»). Stems catch the case endings.
 */
const RESERVED_ROLES = [
  'admin',
  'administrator',
  'support',
  'moderator',
  'mod',
  'staff',
  'official',
  'system',
  'bot',
  'gm',
  'адмін',
  'админ',
  'адміністратор',
  'администратор',
  'підтримка',
  'модератор',
  'офіційний',
  'система',
  'бот',
  // D355: more roles of the people behind the game.
  'admins',
  'mods',
  'moder',
  'модер',
  'owner',
  'helpdesk',
  'security',
  'developer',
].map((w) => fold(w));
const ROLES_SQUEEZED = RESERVED_ROLES.map(squeeze);
/** A role glued to a word that makes it a team («AdminTeam», «SupportTeam»). */
const TEAM_WORDS = ['team', 'crew', 'service', 'bot', 'команда', 'служба', 'бот'].map((w) =>
  fold(w),
);
const RESERVED_STEMS = [
  'адміністрац',
  'администрац',
  'підтримк',
  'поддержк',
  'модерат',
  'moderat',
  'administrat',
  'офіційн',
  'официальн',
  // D355: case endings of «адмін» («Адміни», «Адміна»), developers.
  'адмін',
  'админ',
  'розробн',
  'разработ',
  // D434: «Техпідтримка», «Модерація».
  'техпідтр',
  'техподдер',
  'модерац',
  'moderation',
].map((w) => squeeze(fold(w)));
/** D355: two words that together name the team behind the game («Game Master», «Служба безпеки»). */
const RESERVED_PHRASES = [
  'gamemaster',
  'gameteam',
  'службабезпеки',
  'службабезопасности',
  'безпекагри',
  'командагри',
  'командаигры',
  'власникгри',
  'владелецигры',
].map((w) => squeeze(fold(w)));
/** What the game shows in place of a hidden or missing name (D191): refused as the whole nick, digits aside. */
const RESERVED_WHOLE = ['гравець', 'player', 'гость', 'гість', 'guest'].map((w) => fold(w));

/**
 * D312: a nick is not a way to hand out a contact. Messenger names anywhere, short handles as a word, and a run of
 * 7 or more digits (a phone number), spaces and hyphens between the digits included.
 */
const CONTACT_WORDS = [
  'telegram',
  'телеграм',
  'телега',
  'instagram',
  'інстаграм',
  'инстаграм',
  'whatsapp',
  'ватсап',
  'viber',
  'вайбер',
  'snapchat',
  'discord',
  'дискорд',
  'onlyfans',
  'tiktok',
  'тікток',
  'тикток',
  'школяр',
  'школьн',
  'schoolgirl',
  'schoolboy',
  // D355: more contact and dating words.
  'вконтакт',
  'gmail',
  'ukrnet',
  'icloud',
  'yahoo',
  'outlook',
  'sugardad',
  'sugarbab',
  'sugarmom',
  // D434
  'дайномер',
  'скиньномер',
].map((w) => fold(w));
const CONTACT_HANDLES = [
  'tg',
  'тг',
  'ig',
  'inst',
  'insta',
  'інста',
  'инста',
  'vk',
  'вк',
  'тт',
  'ds',
  'лс',
  'signal',
  'шукаю',
  'ищу',
  'пиши',
].map((w) => fold(w));
/** D355: a handle glued to a name («tganna»). */
const HANDLE_PREFIX = new RegExp(
  `^(?:${['tg', 'тг'].map((w) => fold(w)).join('|')})\\p{L}{3,}`,
  'u',
);
/**
 * D355: an age of 10–17 next to a word about age or sex («дівчина 13», «13 років», «f13», «13yo girl»): a nick that
 * advertises a child. A year («Олена 2010») or a number after a name («Josh17») is not.
 */
const AGE_WORDS = [
  'дівчина',
  'дівчинка',
  'дівчинці',
  'хлопець',
  'хлопчик',
  'хлопцю',
  'девушка',
  'девочка',
  'парень',
  'мальчик',
  'girl',
  'boy',
  'рік',
  'роки',
  'років',
  'рочки',
  'рочків',
  'лет',
  'годик',
  'годиков',
  'год',
  'года',
  'мені',
  'мне',
  'yo',
  'yrs',
].map((w) => fold(w));
/** «f13», «13f», «m14», «13yo» in one word; a letter on its own («F-16», «Анна М 15») is not an age. */
const AGE_MARKED = /^(?:(?:f|m|yo|y)\p{N}+|\p{N}+(?:f|m|yo|y))$/u;
/**
 * D355: real surnames, places and words the stems above would refuse («Пізднюк», «Москальчук», «Shiitake»). Only the
 * whole word is allowed; anything around it is still checked.
 */
const ALLOWED_WORDS = [
  'дрочин',
  'пізднюк',
  'москальчук',
  'москаленко',
  'хохолко',
  'кацапова',
  'кацапов',
  'дебілья',
  'shiitake',
  'viberg',
  'kikelia',
  'chinka',
  'лохвиця',
].map((w) => fold(w));
const PHONE = /\d{7,}/u;

/** Hangul fillers are letters that draw nothing. */
const INVISIBLE = /[\u115F\u1160\u3164\uFFA0]/u;

/** Apostrophes: ASCII, typographic and the Ukrainian modifier letter. */
const ALLOWED = /^[\p{L}\p{N} '’ʼ-]+$/u;

export type NickCheck =
  | { readonly ok: true; readonly nick: string }
  | { readonly ok: false; readonly error: 'invalid' | 'denied' };

export function checkNick(raw: string): NickCheck {
  const nick = raw.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  const length = [...nick].length;
  if (length < 1 || length > MAX_NICK_LENGTH || !ALLOWED.test(nick))
    return { ok: false, error: 'invalid' };
  if (!/[\p{L}\p{N}]/u.test(nick) || INVISIBLE.test(nick)) return { ok: false, error: 'invalid' };
  const all = nick
    .split(/[\s'’ʼ-]+/u)
    .map((w) => fold(w))
    .filter((w) => w !== '');
  const words = all.filter((w) => !ALLOWED_WORDS.includes(w));
  if (words.length === 0) return { ok: true, nick };
  // The whole nick with the spaces gone («f u c k»), each word read on its own (digits never across a gap).
  const whole = [
    ...new Set(
      [
        words.join(''),
        ...(['i', 'l'] as const).map((one) => words.map((w) => leetWord(w, one)).join('')),
      ].map(squeeze),
    ),
  ];
  const perWord = words.map((w) => wordVariants(w).map((v) => v.replace(/\p{N}/gu, '')));
  const wordForms = perWord.flat().map(squeeze);
  for (const { word, wholeWord } of DENIED_WORDS) {
    if (word === '') continue;
    if (
      wholeWord
        ? wordForms.includes(word) || whole.includes(word)
        : whole.some((v) => v.includes(word))
    )
      return { ok: false, error: 'denied' };
  }
  if (DENIED_NUMBERS.some((n) => nick.includes(n))) return { ok: false, error: 'denied' };
  const names = [...nameVariants(fold(nick)), ...nameVariants(translit(nick))];
  if (names.some((v) => RESERVED_NAMES.some((w) => nameForm(v).includes(w))))
    return { ok: false, error: 'denied' };
  const split = nick.split(/[\s'’ʼ-]+/u).filter((w) => w !== '');
  // D434: «Р о л л і с л» spelled out letter by letter is one word.
  const spelled =
    split.length >= 3 && split.every((w) => [...w].length === 1) ? [split.join('')] : [];
  if ([...split, ...spelled].some((w) => nameForm(translit(w)).startsWith(CYRILLIC_NAME_STEM)))
    return { ok: false, error: 'denied' };
  const isRole = (form: string): boolean => {
    const w = squeeze(form);
    return (
      w !== '' &&
      (ROLES_SQUEEZED.includes(w) ||
        RESERVED_STEMS.some((stem) => w.startsWith(stem)) ||
        RESERVED_ROLES.some((r) => form.startsWith(r) && TEAM_WORDS.includes(form.slice(r.length))))
    );
  };
  // «Admln»: l for i, as in our names.
  if (perWord.some((forms) => forms.some((f) => isRole(f) || isRole(f.replaceAll('l', 'i')))))
    return { ok: false, error: 'denied' };
  const bare = words.map((w) => w.replace(/\p{N}/gu, '')).filter((w) => w !== '');
  if (RESERVED_PHRASES.some((p) => squeeze(bare.join('')).includes(p)))
    return { ok: false, error: 'denied' };
  const ageNumber = words.some((w) =>
    (w.match(/\p{N}+/gu) ?? []).some((n) => Number(n) >= 10 && Number(n) <= 17),
  );
  const ageWord = words.some(
    (w) => AGE_MARKED.test(w) || AGE_WORDS.includes(w.replace(/\p{N}/gu, '')),
  );
  if (ageNumber && ageWord) return { ok: false, error: 'denied' };
  if (RESERVED_WHOLE.includes(bare.join(''))) return { ok: false, error: 'denied' };
  if (
    whole.some((v) => CONTACT_WORDS.some((w) => v.includes(w))) ||
    words.some((w) => CONTACT_HANDLES.includes(w.replace(/\p{N}/gu, ''))) ||
    whole.some((v) => HANDLE_PREFIX.test(v)) ||
    PHONE.test(nick.replace(/[\s'’ʼ-]/gu, ''))
  )
    return { ok: false, error: 'denied' };
  return { ok: true, nick };
}

/** Handles one request to PROFILE_NICK_PATH. Never throws. */
export async function handleNick(
  auth: GameAuth,
  limits: RateLimitStore | null,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'POST') return send(res, 405);
    const headers = new Headers();
    if (req.headers.authorization !== undefined)
      headers.set('authorization', req.headers.authorization);
    const session = await auth.api.getSession({ headers });
    if (session === null) return send(res, 401);
    if (isDeleting(session.user)) return send(res, 403, { error: 'deleting' });
    // Counted before validation, so the denylist cannot be probed without limit.
    if (limits !== null) {
      const r = await limits.hit(
        `nick:${session.user.id}`,
        NICK_CHANGES.windowMs,
        NICK_CHANGES.max,
        Date.now(),
      );
      if (!r.allowed) {
        metrics.rateLimited.inc('nick');
        return send(res, 429, { retryAfterMs: r.retryAfterMs });
      }
    }
    const raw = await readBody(req, 1024);
    if (raw === null) return send(res, 413);
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return send(res, 400, { error: 'invalid' });
    }
    const body = Body.safeParse(json);
    if (!body.success) return send(res, 400, { error: 'invalid' });
    let nick: string;
    if ('reroll' in body.data) {
      nick = generateNick(nickLocale(req.headers['accept-language']));
    } else {
      // D313: moderation fixed the nick for a while; a generated one (reroll) is still fine.
      const locked = session.user.nickLockedUntil;
      if (locked != null && new Date(locked) > new Date())
        return send(res, 403, { error: 'locked', until: new Date(locked).toISOString() });
      const c = checkNick(body.data.nick);
      if (!c.ok) return send(res, 400, { error: c.error });
      nick = c.nick;
    }
    const ctx = await auth.$context;
    // A guest's display name is its nick (D31).
    await ctx.internalAdapter.updateUser(session.user.id, { nick, name: nick });
    return send(res, 200, { nick });
  } catch (e) {
    console.error('nick request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}
