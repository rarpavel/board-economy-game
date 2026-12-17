/**
 * #47: player-facing text comes from i18n keys. Fails on Cyrillic in string literals, templates or JSX text anywhere
 * in src outside the catalogues. Comments are fine (the TypeScript scanner skips them).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const CYRILLIC = /[\u0400-\u04FF]/;
/**
 * src/i18n holds the catalogues. src/plan/cellLabel.ts holds the texts-v1 §7 cell template (CELL_A11Y_UK and EN) from
 * spike #10; it moves into the catalogue with the «План» layer (#106).
 */
const ALLOWED = [/^i18n\//, /^plan\/cellLabel\.ts$/];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return files(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

const TEXT_KINDS = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
  ts.SyntaxKind.JsxText,
]);

function hardcoded(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (TEXT_KINDS.has(node.kind) && CYRILLIC.test(node.getText(source))) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      found.push(`${relative(SRC, file)}:${line + 1}: ${node.getText(source).trim()}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe('no hard-coded player-facing text', () => {
  it('src/** outside the catalogues', () => {
    const offenders = files(SRC)
      .filter((f) => !ALLOWED.some((re) => re.test(relative(SRC, f))))
      .flatMap(hardcoded);
    expect(offenders).toEqual([]);
  });

  it('catches a literal, a template and JSX text', () => {
    const tmp = ts.createSourceFile(
      'x.tsx',
      'const a = "Старт"; const b = `Хід: ${n}`; const c = <b>Кинути</b>; // Коментар',
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const kinds: string[] = [];
    const visit = (node: ts.Node): void => {
      if (TEXT_KINDS.has(node.kind) && CYRILLIC.test(node.getText(tmp))) {
        kinds.push(ts.SyntaxKind[node.kind]);
      }
      ts.forEachChild(node, visit);
    };
    visit(tmp);
    expect(kinds).toEqual(['StringLiteral', 'TemplateHead', 'JsxText']);
  });
});
