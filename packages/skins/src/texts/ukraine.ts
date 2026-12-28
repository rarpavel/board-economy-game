/**
 * Texts of the «Україна» skin read from the product docs (issue 84 decision 2: one source per string). The docs stay
 * the source: `docs/product/texts-v1.md` §5.2–5.6 and §9.1, with `docs/product/event-deck.md` as the check of the UK
 * card texts (D246). A rename is a docs edit plus a re-import (`node scripts/import-texts.ts`).
 *
 * Markdown tables are a brittle source, so the parser reads only the listed sections and throws on any shape it does
 * not know instead of guessing.
 */
import {
  CARD_IDS,
  CELL_COUNT,
  CHOICE_CARDS,
  GROUP_IDS,
  LASTING_CARDS,
  ROLE_IDS,
  TERM_KEYS,
} from '../manifest.ts';

/** Text key (texts-v1 §9.1 names) → string, per locale. */
export interface SkinTexts {
  readonly uk: Readonly<Record<string, string>>;
  readonly en: Readonly<Record<string, string>>;
}

/** Edit marks of the docs («✎ v1.1», «🔵») are not part of a string. */
function clean(cell: string): string {
  return cell
    .replace(/✎\s*v[\d.]+/g, '')
    .replace(/🔵/g, '')
    .trim();
}

/** Rows of the first table after the heading that starts with `heading`, header and rule rows dropped. */
export function tableAfter(md: string, heading: string): string[][] {
  const lines = md.split('\n');
  const at = lines.findIndex((l) => l.startsWith(heading));
  if (at < 0) throw new Error(`texts: no heading «${heading}»`);
  const first = lines.findIndex((l, i) => i > at && l.startsWith('|'));
  if (first < 0) throw new Error(`texts: no table after «${heading}»`);
  if (lines.slice(at + 1, first).some((l) => l.startsWith('#')))
    throw new Error(`texts: no table in «${heading}»`);
  const rows: string[][] = [];
  for (let i = first; i < lines.length && (lines[i] ?? '').startsWith('|'); i++) {
    const cells = (lines[i] ?? '').split('|').slice(1, -1).map(clean);
    rows.push(cells);
  }
  // Header, then the `---` rule.
  return rows.slice(2);
}

export function cell(row: readonly string[], i: number, where: string): string {
  const v = row[i];
  if (v === undefined || v === '') throw new Error(`texts: empty column ${i} in ${where}`);
  return v;
}

export function pair(value: string, where: string): [string, string] {
  const parts = value.split(' / ');
  const [uk, en] = parts;
  if (parts.length !== 2 || uk === undefined || en === undefined || uk === '' || en === '')
    throw new Error(`texts: expected «UK / EN» in ${where}, got «${value}»`);
  return [uk.trim(), en.trim()];
}

export type Out = { uk: Record<string, string>; en: Record<string, string> };

function cells(md: string, out: Out): void {
  const rows = tableAfter(md, '### 5.2 ');
  if (rows.length !== CELL_COUNT) throw new Error(`texts: §5.2 has ${rows.length} cells`);
  rows.forEach((row, n) => {
    const where = `§5.2 row ${n}`;
    if (cell(row, 0, where) !== String(n)) throw new Error(`texts: ${where} is out of order`);
    out.uk[`cell.${n}`] = cell(row, 2, where);
    out.uk[`cell.${n}.short`] = cell(row, 3, where);
    out.en[`cell.${n}`] = cell(row, 4, where);
    out.en[`cell.${n}.short`] = cell(row, 5, where);
  });
}

function groups(md: string, out: Out): void {
  const rows = tableAfter(md, '### 5.3 ');
  for (const g of GROUP_IDS) {
    const row = rows.find((r) => r[0] === g);
    if (row === undefined) throw new Error(`texts: §5.3 has no group ${g}`);
    const where = `§5.3 group ${g}`;
    out.uk[`group.${g}`] = cell(row, 1, where);
    out.en[`group.${g}`] = cell(row, 2, where);
    [out.uk[`group.${g}.badge`], out.en[`group.${g}.badge`]] = pair(cell(row, 3, where), where);
  }
}

function stages(md: string, out: Out): void {
  const line = md.split('\n').find((l) => l.startsWith('Обидва скіни: 1 — '));
  const m =
    line === undefined
      ? null
      : /1 — (.+?) \/ (.+?), 2 — (.+?) \/ (.+?), 3 — (.+?) \/ (.+?)\./.exec(line);
  if (m === null) throw new Error('texts: §5.4 stage line not found');
  for (const n of [1, 2, 3]) {
    out.uk[`stage.${n}`] = (m[n * 2 - 1] ?? '').trim();
    out.en[`stage.${n}`] = (m[n * 2] ?? '').trim();
  }
}

function roles(md: string, out: Out): void {
  const rows = tableAfter(md, '### 5.5 ');
  for (const r of ROLE_IDS) {
    const row = rows.find((x) => x[0] === r);
    if (row === undefined) throw new Error(`texts: §5.5 has no role ${r}`);
    const where = `§5.5 role ${r}`;
    const uk = /^(.+?) · «(.+)»$/.exec(cell(row, 1, where));
    const en = /^(.+?) · "(.+)"$/.exec(cell(row, 2, where));
    if (uk === null || en === null) throw new Error(`texts: ${where}: expected «name · line»`);
    out.uk[`role.${r}.character`] = uk[1] ?? '';
    out.uk[`role.${r}.line`] = uk[2] ?? '';
    out.en[`role.${r}.character`] = en[1] ?? '';
    out.en[`role.${r}.line`] = en[2] ?? '';
  }
}

export interface CardSide {
  readonly options: RegExp;
  readonly badge: RegExp;
}
export const UK_SIDE: CardSide = { options: /^«(.+)» \/ «(.+)»$/, badge: /^бейдж «(.+)»$/ };
export const EN_SIDE: CardSide = { options: /^"(.+)" \/ "(.+)"$/, badge: /^badge "(.+)"$/ };

export function card(
  id: string,
  source: string,
  side: CardSide,
  into: Record<string, string>,
): void {
  const where = `§5.6 card ${id}`;
  const [head, ...rest] = source.split(' · ');
  const m = /^\*\*(.+?)\.\*\* (.+)$/.exec(head ?? '');
  if (m === null) throw new Error(`texts: ${where}: expected «**Title.** text»`);
  into[`card.${id}.title`] = m[1] ?? '';
  into[`card.${id}.text`] = m[2] ?? '';
  for (const part of rest) {
    const options = side.options.exec(part);
    const badge = side.badge.exec(part);
    if (options !== null) {
      into[`card.${id}.opt1`] = options[1] ?? '';
      into[`card.${id}.opt2`] = options[2] ?? '';
    } else if (badge !== null) into[`card.${id}.badge`] = badge[1] ?? '';
  }
  const choice = CHOICE_CARDS.includes(id);
  if (choice !== `card.${id}.opt1` in into)
    throw new Error(`texts: ${where}: options ${choice ? 'missing' : 'not expected'}`);
  const lasting = LASTING_CARDS.includes(id);
  if (lasting !== `card.${id}.badge` in into)
    throw new Error(`texts: ${where}: badge ${lasting ? 'missing' : 'not expected'}`);
}

function cards(md: string, out: Out): void {
  const rows = tableAfter(md, '### 5.6 ');
  for (const id of CARD_IDS) {
    const row = rows.find((r) => r[0] === id);
    if (row === undefined) throw new Error(`texts: §5.6 has no card ${id}`);
    card(id, cell(row, 1, `§5.6 card ${id}`), UK_SIDE, out.uk);
    card(id, cell(row, 2, `§5.6 card ${id}`), EN_SIDE, out.en);
  }
}

/** texts-v1 §9.1 «Значення `terms`»: column 1 is the «Україна» skin, column 2 the island. */
export function terms(
  md: string,
  out: Out,
  column: 1 | 2 = 1,
  heading = '**Значення `terms` для обох скінів.**',
): void {
  const rows = tableAfter(md, heading);
  for (const k of TERM_KEYS) {
    const row = rows.find((r) => r[0] === `\`${k}\``);
    if (row === undefined) throw new Error(`texts: §9.1 has no ${k}`);
    [out.uk[k], out.en[k]] = pair(cell(row, column, `§9.1 ${k}`), `§9.1 ${k}`);
  }
}

/** UK card texts of event-deck.md («Текст» column), by card id. */
export function deckTexts(deckMd: string): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const heading of ['## Особисті', '## Глобальні']) {
    for (const row of tableAfter(deckMd, heading)) {
      const id = row[0];
      if (id !== undefined && id !== '') out[id] = cell(row, 1, `event-deck card ${id}`);
    }
  }
  for (const id of CARD_IDS)
    if (out[id] === undefined) throw new Error(`texts: event-deck has no card ${id}`);
  return out;
}

/**
 * D246: the UK text of a card is the deck's «Текст» verbatim. Where the deck writes title and text as one sentence
 * («Торги на площі: гукни покупців!»), texts-v1 §5.6 splits it into the title and the text with a capital letter.
 * Returns the ids that say something else.
 */
export function deckMismatches(texts: SkinTexts, deckMd: string): string[] {
  const deck = deckTexts(deckMd);
  return CARD_IDS.filter((id) => {
    const title = texts.uk[`card.${id}.title`] ?? '';
    const text = texts.uk[`card.${id}.text`] ?? '';
    const joined = `${title}: ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
    return deck[id] !== text && deck[id] !== joined;
  });
}

/** Every text of the «Україна» skin that texts-v1 gives, by key. */
export function parseUkraineTexts(textsMd: string): SkinTexts {
  const out: Out = { uk: {}, en: {} };
  cells(textsMd, out);
  groups(textsMd, out);
  stages(textsMd, out);
  roles(textsMd, out);
  cards(textsMd, out);
  terms(textsMd, out);
  return out;
}

type Json = Record<string, unknown>;

function object(value: unknown, where: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error(`texts: manifest has no ${where}`);
  return value as Json;
}

/** Where a UK text lives in a manifest: the object and its field (texts-v1 §9.1, column «Поле SkinManifest»). */
function ukSlot(manifest: Json, key: string): [Json, string] {
  const [kind = '', id = '', part] = key.split('.');
  const entry = (table: string): Json =>
    object(object(manifest[table], table)[id], `${table}.${id}`);
  if (kind === 'term') return [object(manifest['terms'], 'terms'), key];
  if (kind === 'cell' && part === undefined) return [entry('cells'), 'name'];
  if (kind === 'cell' && part === 'short') return [entry('cells'), 'shortName'];
  if (kind === 'cell' && part === 'a11y') return [entry('cells'), 'a11y'];
  if (kind === 'group' && part === undefined) return [entry('groups'), 'name'];
  if (kind === 'stage') return [object(manifest, 'root'), `stageNames.${id}`];
  if (kind === 'role' && part === 'character') return [entry('roles'), 'characterName'];
  if (kind === 'role' && part === 'line') return [entry('roles'), 'toastLine'];
  if (kind === 'card' && part !== undefined) return [entry('cards'), part];
  // Keys without a field of their own (the city badge of a group) sit in `locales.uk`.
  const locales = object(manifest['locales'], 'locales');
  return [object(locales['uk'], 'locales.uk'), key];
}

function stageNames(manifest: Json): unknown[] {
  const names = manifest['stageNames'];
  if (!Array.isArray(names)) throw new Error('texts: manifest has no stageNames');
  return names as unknown[];
}

function readUk(manifest: Json, key: string): unknown {
  const [holder, field] = ukSlot(manifest, key);
  return field.startsWith('stageNames.')
    ? stageNames(manifest)[Number(field.slice(11)) - 1]
    : holder[field];
}

function writeUk(manifest: Json, key: string, value: string): void {
  const [holder, field] = ukSlot(manifest, key);
  if (field.startsWith('stageNames.')) stageNames(manifest)[Number(field.slice(11)) - 1] = value;
  else holder[field] = value;
}

/** Keys whose manifest value differs from the docs, one `locale key: manifest ≠ docs` line each. */
export function textDifferences(manifest: Json, texts: SkinTexts): string[] {
  const out: string[] = [];
  for (const [key, want] of Object.entries(texts.uk)) {
    const got = readUk(manifest, key);
    if (got !== want) out.push(`uk ${key}: «${String(got)}» ≠ «${want}»`);
  }
  const en = object(object(manifest['locales'], 'locales')['en'] ?? {}, 'locales.en');
  for (const [key, want] of Object.entries(texts.en)) {
    if (en[key] !== want) out.push(`en ${key}: «${String(en[key])}» ≠ «${want}»`);
  }
  return out;
}

/** Writes every docs text into the manifest, in place; art, colours and name checks stay as they are. */
export function applyTexts(manifest: Json, texts: SkinTexts): void {
  for (const [key, value] of Object.entries(texts.uk)) writeUk(manifest, key, value);
  const locales = object(manifest['locales'], 'locales');
  locales['en'] ??= {};
  Object.assign(object(locales['en'], 'locales.en'), texts.en);
  // texts-v1 §9.1: a corner carries the same value as its term.
  const corners = object(manifest['corners'], 'corners');
  for (const c of ['start', 'jail', 'fair', 'goToJail']) {
    const v = texts.uk[`term.${c}`];
    if (v !== undefined) corners[c] = v;
  }
}
