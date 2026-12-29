// texts-doc.mjs: the game's copy as one text, for the checks that compare code with it and for the skin import.
// docs/product/texts-v1.md comes first, then every docs/product/texts/*.md (README.md aside) in name order. New copy
// goes in a new file there, not appended to texts-v1.md: parallel PRs appending to one file conflicted.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DOCS = fileURLToPath(new URL('../docs/product/', import.meta.url));

/** The files in read order, repository-relative. */
export function textsFiles() {
  const extra = readdirSync(`${DOCS}texts`)
    .filter((n) => n.endsWith('.md') && n !== 'README.md')
    .sort()
    .map((n) => `docs/product/texts/${n}`);
  return ['docs/product/texts-v1.md', ...extra];
}

/** Keys of the `| \`key\` | …` rows of one file. */
const keysOf = (text) => [...text.matchAll(/^\| `([a-z][\w.]*)`/gm)].map((m) => m[1] ?? '');

/**
 * All the files joined, each on its own lines. A file in texts/ starts with a `## ` section heading, so a check that
 * reads a section up to the next `## ` never runs into another file's rows, and holds no key an earlier file has: a
 * later row would silently win over the one in texts-v1.md.
 */
export function readTexts() {
  const seen = new Set();
  return textsFiles()
    .map((rel) => {
      const text = readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), 'utf8');
      const keys = keysOf(text);
      if (rel !== 'docs/product/texts-v1.md') {
        if (!text.startsWith('## '))
          throw new Error(`${rel} must start with a "## " section heading`);
        const twice = keys.filter((k, i) => seen.has(k) || keys.indexOf(k) !== i);
        if (twice.length > 0)
          throw new Error(
            `${rel} repeats keys (of an earlier file or its own): ${twice.join(', ')}`,
          );
      }
      for (const k of keys) seen.add(k);
      return text.endsWith('\n') ? text : `${text}\n`;
    })
    .join('\n');
}
