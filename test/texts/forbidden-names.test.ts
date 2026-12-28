/**
 * No player-facing text uses another game's names: the UK and EN catalogues, every string literal in the packages'
 * source (server emails, page previews, bot and nick names), the client's static pages and the app shells.
 * The list of names has one home, packages/skins/src/forbidden-words.test.ts, which checks the skin packs. That file is
 * a committed, protected test with no exports, so the patterns are read from its source instead of being copied here.
 * The texts in the ralevio-site repository (rollisle.com, ralevio.com) are not covered.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { en } from '../../packages/client/src/i18n/en.ts';
import { uk } from '../../packages/client/src/i18n/uk.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const PACK_TEST = 'packages/skins/src/forbidden-words.test.ts';

const read = (file: string): string => readFileSync(`${ROOT}/${file}`, 'utf8');
const parse = (name: string, text: string): ts.SourceFile =>
  ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

/** The regular expressions of `const FORBIDDEN = [...]` in the pack test. */
function packPatterns(): RegExp[] {
  const out: RegExp[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText() === 'FORBIDDEN' &&
      node.initializer !== undefined &&
      ts.isArrayLiteralExpression(node.initializer)
    ) {
      for (const e of node.initializer.elements) {
        const m = /^\/(.+)\/([a-z]*)$/s.exec(e.getText());
        if (m === null) throw new Error(`${PACK_TEST}: not a regex literal: ${e.getText()}`);
        out.push(new RegExp(m[1] ?? '', m[2]));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(PACK_TEST, read(PACK_TEST)));
  return out;
}

/** Owners and other games of the genre, and case forms the pack list does not need. */
const OTHER_NAMES: readonly RegExp[] = [
  /hasbro/i,
  /хасбро/i,
  /parker brothers/i,
  /board kings/i,
  /business tour/i,
  /richup/i,
  /\brento\b/i,
  /modoo marble/i,
  /безкоштовн\p{L}+ (стоян|паркін|паркув|парков)/iu,
  /громадськ\p{L}+ скарбни/iu,
  /електричн\p{L}+ компан/iu,
  /прибутков\p{L}+ подат/iu,
  /подат\p{L}+ на (прибут|розкіш|розкош)/iu,
];

/** Ordinary words that are a name only alone, in quotes or as a card: «Останній шанс» and "a good chance" pass. */
const ORDINARY = ['chance', 'шанс'];
const ORDINARY_AS_NAME =
  /^(chance|шанс)[.!]?$|[«"“](chance|шанс\p{L}{0,2})[»"”]|\bchance (card|cell|space)|(карт|клітин)\p{L}* шанс/iu;
/** `jail` is the engine's id of the cell type, so code may hold it; as a text it has a capital or a preposition. */
const JAIL_AS_TEXT = /\bJail\b|\b(in|to|the|from|of) jail\b/;
/** The start corner. The button "Go" is an ordinary word. */
const GO = /\bpass go\b/i;
const GO_UPPER = /\bGO\b/;

const PACK = packPatterns();
const NAMES = [
  ...PACK.filter((re) => !ORDINARY.some((w) => re.test(w)) && !re.test('jail')),
  ...OTHER_NAMES,
  ORDINARY_AS_NAME,
  GO,
];
const TEXT_PATTERNS = [...NAMES, /\bjail\b/i, GO_UPPER];
const CODE_PATTERNS = [...NAMES, JAIL_AS_TEXT];

const uses = (patterns: readonly RegExp[], s: string): boolean => {
  const text = s.replace(/\s+/g, ' '); // a no-break space or a wrapped line hides no name
  return patterns.some((re) => re.test(text));
};

/** A catalogue message without its simple placeholders: `{term.jail}` is a key, the skin supplies the word. */
const inCatalogue = (s: string): boolean => uses(TEXT_PATTERNS, s.replace(/\{\s*[\w.]+\s*\}/g, ''));

function literalHits(file: string, text: string): string[] {
  const source = parse(file, text);
  const hits: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isStringLiteralLike(node) ||
        ts.isJsxText(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddleOrTemplateTail(node)) &&
      uses(CODE_PATTERNS, node.text)
    ) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      hits.push(`${file}:${line + 1}: ${node.text.trim()}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return hits;
}

const lineHits = (file: string, patterns: readonly RegExp[]): string[] =>
  read(file)
    .split('\n')
    .flatMap((l, i) => (uses(patterns, l) ? [`${file}:${i + 1}: ${l.trim().slice(0, 200)}`] : []));

/** Files in the working tree that git does not ignore. */
function files(...paths: string[]): string[] {
  const out = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', ...paths], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return [...new Set(out.split('\n').filter((f) => f !== ''))];
}

describe("other games' names in player-facing text", () => {
  it('reads the list of the pack test', () => {
    expect(PACK.length).toBeGreaterThanOrEqual(29);
    expect(PACK.filter((re) => ORDINARY.some((w) => re.test(w)))).toHaveLength(2);
    expect(PACK.filter((re) => re.test('jail'))).toHaveLength(1);
  });

  it.each(Object.entries({ uk, en }))('catalogue %s', (_locale, catalogue) => {
    const hits = Object.entries(catalogue).filter(([, text]) => inCatalogue(text));
    expect(hits).toEqual([]);
  });

  it('string literals in the source of the packages', () => {
    const sources = files('packages/*/src/*', 'packages/client/functions').filter(
      (f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f),
    );
    expect(sources.length).toBeGreaterThan(300);
    expect(sources.flatMap((f) => literalHits(f, read(f)))).toEqual([]);
  });

  it('static pages of the client and the app shells', () => {
    const pages = files('packages/client/index.html', 'packages/client/public', 'apps').filter(
      (f) => /\.(html|js|cjs|mjs|json|xml|webmanifest|svg|java)$/.test(f),
    );
    expect(pages).toContain('packages/client/index.html');
    expect(pages).toContain('apps/mobile/android/app/src/main/res/values/strings.xml');
    expect(pages.flatMap((f) => lineHits(f, TEXT_PATTERNS))).toEqual([]);
  });

  it('skin packs, for the names the pack test does not list', () => {
    const manifests = files('packages/skins/packs').filter((f) => f.endsWith('/manifest.json'));
    expect(manifests.length).toBeGreaterThan(1);
    expect(manifests.flatMap((f) => lineHits(f, OTHER_NAMES))).toEqual([]);
  });

  it.each([
    'Monopoly',
    'Монополію',
    'Hasbro',
    'Go to Jail',
    'Біля безкоштовної стоянки',
    'Іди до вʼязниці',
    'Картка «Шанс»',
    'Chance',
    'Collect 200 as you pass GO',
    'Draw a Chance card',
    'Візьми картку Шансу',
    'З громадської скарбниці',
    'Безкоштовний паркінг',
    'Сплати прибуткового податку',
    'Free\u00a0Parking',
  ])('catches «%s» in a catalogue', (text) => {
    expect(inCatalogue(text)).toBe(true);
  });

  it.each([
    'Go',
    'Good luck!',
    'Three doubles: {term.jail}',
    'Останній шанс зробити ставку',
    'Every player has a fair chance',
    'Collect rent and go to the next cell',
    'Паркан і парк',
    'Безкоштовно',
    'Податок з кожного гравця',
  ])('lets «%s» through', (text) => {
    expect(inCatalogue(text)).toBe(false);
  });

  it('in code, catches a text and lets the engine id through', () => {
    const code =
      "const a = 'jail'; const b = t('term.jail'); const c = 'Go to jail'; const d = <b>Monopoly</b>;" +
      ' const e = `Free Parking ${n}`; // Free Parking in a comment';
    expect(literalHits('x.tsx', code)).toEqual([
      'x.tsx:1: Go to jail',
      'x.tsx:1: Monopoly',
      'x.tsx:1: Free Parking',
    ]);
  });
});
