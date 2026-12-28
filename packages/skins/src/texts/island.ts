/**
 * Texts of the «Острів Rollisle» skin read from the product docs (issue 117 decision 1, same rule as issue 84: one
 * source per string). `docs/product/neutral-skin.md` v1.2 §3–§6 give cells, groups, stages, the deck «Записки» and the
 * characters; `docs/product/texts-v1.md` §9.1 gives the island column of `term.*`.
 */
import { CARD_IDS, CELL_COUNT, GROUP_IDS, ROLE_IDS } from '../manifest.ts';
import {
  card,
  cell,
  EN_SIDE,
  pair,
  tableAfter,
  terms,
  UK_SIDE,
  type Out,
  type SkinTexts,
} from './ukraine.ts';

function cells(md: string, out: Out): void {
  const rows = tableAfter(md, '## 4. ');
  if (rows.length !== CELL_COUNT) throw new Error(`texts: neutral §4 has ${rows.length} cells`);
  rows.forEach((row, n) => {
    const where = `neutral §4 row ${n}`;
    if (cell(row, 0, where) !== String(n)) throw new Error(`texts: ${where} is out of order`);
    out.uk[`cell.${n}`] = cell(row, 2, where);
    out.uk[`cell.${n}.short`] = cell(row, 3, where);
    out.en[`cell.${n}`] = cell(row, 4, where);
    out.en[`cell.${n}.short`] = cell(row, 5, where);
    [out.uk[`cell.${n}.a11y`], out.en[`cell.${n}.a11y`]] = pair(cell(row, 6, where), where);
  });
}

function groups(md: string, out: Out): void {
  const rows = tableAfter(md, '## 3. ');
  for (const g of GROUP_IDS) {
    const row = rows.find((r) => r[0] === g);
    if (row === undefined) throw new Error(`texts: neutral §3 has no group ${g}`);
    const where = `neutral §3 group ${g}`;
    out.uk[`group.${g}`] = cell(row, 2, where);
    out.en[`group.${g}`] = cell(row, 3, where);
    [out.uk[`group.${g}.badge`], out.en[`group.${g}.badge`]] = pair(cell(row, 4, where), where);
  }
}

function stages(md: string, out: Out): void {
  const line = md.split('\n').find((l) => l.startsWith('**Стадії покращень**'));
  const m =
    line === undefined
      ? null
      : /1 — (.+?) \/ (.+?), 2 — (.+?) \/ (.+?), 3 — (.+?) \/ (.+?)\./.exec(line);
  if (m === null) throw new Error('texts: neutral §4 stage line not found');
  for (const n of [1, 2, 3]) {
    out.uk[`stage.${n}`] = (m[n * 2 - 1] ?? '').trim();
    out.en[`stage.${n}`] = (m[n * 2] ?? '').trim();
  }
}

function cards(md: string, out: Out): void {
  const rows = [...tableAfter(md, '### Особисті'), ...tableAfter(md, '### Глобальні')];
  for (const id of CARD_IDS) {
    const row = rows.find((r) => r[0] === id);
    if (row === undefined) throw new Error(`texts: neutral §5 has no card ${id}`);
    card(id, cell(row, 1, `neutral §5 card ${id}`), UK_SIDE, out.uk);
    card(id, cell(row, 2, `neutral §5 card ${id}`), EN_SIDE, out.en);
  }
}

function roles(md: string, out: Out): void {
  const rows = tableAfter(md, '## 6. ');
  for (const r of ROLE_IDS) {
    const row = rows.find((x) => x[0] === r);
    if (row === undefined) throw new Error(`texts: neutral §6 has no role ${r}`);
    const where = `neutral §6 role ${r}`;
    const uk = /^(.+?) · «(.+)»$/.exec(cell(row, 1, where));
    const en = /^(.+?) · "(.+)"$/.exec(cell(row, 2, where));
    if (uk === null || en === null) throw new Error(`texts: ${where}: expected «name · line»`);
    out.uk[`role.${r}.character`] = uk[1] ?? '';
    out.uk[`role.${r}.line`] = uk[2] ?? '';
    out.en[`role.${r}.character`] = en[1] ?? '';
    out.en[`role.${r}.line`] = en[2] ?? '';
  }
}

/** What every skin document gives in its §3–§6, laid out as neutral-skin.md. */
function skinTexts(md: string): Out {
  const out: Out = { uk: {}, en: {} };
  cells(md, out);
  groups(md, out);
  stages(md, out);
  roles(md, out);
  cards(md, out);
  return out;
}

/** Every text of a skin with its own document (docs/product/space-skin.md): §3–§6 and its terms in §7. */
export function parseSkinDoc(md: string): SkinTexts {
  const out = skinTexts(md);
  terms(md, out, 1, '## 7. ');
  return out;
}

/** Every text of the island skin that neutral-skin.md and texts-v1 §9.1 give, by key. */
export function parseIslandTexts(neutralMd: string, textsMd: string): SkinTexts {
  const out = skinTexts(neutralMd);
  terms(textsMd, out, 2);
  return out;
}
