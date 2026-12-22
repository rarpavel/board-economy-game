/**
 * Third-party notices of the client build (legal audit 22.12, zone 3 B3-1/B4-1): the minified bundle drops every
 * licence comment, yet MIT, BSD, ISC, Apache-2.0 and OFL ask to ship the copyright notice and the licence text with
 * each copy, and GSAP's standard licence forbids removing its notice. The build therefore writes
 * `third-party-notices.txt` next to `index.html`: one entry per package whose code or font ended up in the bundle,
 * with its licence file (and NOTICE), or, for a package without one, the licence comment of its own source.
 * Settings → «Документи» links the file.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

export const NOTICES_FILE = 'third-party-notices.txt';

const LICENSE_FILE = /^(licen[cs]e|copying|notice)(\.(md|txt|markdown))?$/i;
const LICENSE_COMMENT = /\/\*[!*]?[^]*?(?:@license|Copyright)[^]*?\*\//;

export interface NoticePackage {
  readonly name: string;
  readonly version: string;
  readonly license: string;
  readonly root: string;
  /** Bundled files of the package, for a licence comment when it ships no licence file. */
  readonly files: readonly string[];
}

/** The package directory a bundled module id belongs to, or null for our own code and virtual modules. */
export function packageRoot(id: string): string | null {
  const path = id.replaceAll('\\', '/').split('?')[0] ?? '';
  const at = path.lastIndexOf('/node_modules/');
  if (at < 0) return null;
  const rest = path.slice(at + '/node_modules/'.length).split('/');
  const depth = rest[0]?.startsWith('@') === true ? 2 : 1;
  if (rest.length <= depth) return null;
  return `${path.slice(0, at)}/node_modules/${rest.slice(0, depth).join('/')}`;
}

/** Groups bundled module ids by package; private packages (the workspace) are left out. */
export function bundledPackages(
  ids: Iterable<string>,
  read: (path: string) => string = (p) => readFileSync(p, 'utf8'),
): NoticePackage[] {
  const files = new Map<string, string[]>();
  for (const id of ids) {
    const root = packageRoot(id);
    if (root === null) continue;
    const list = files.get(root) ?? [];
    list.push(id.split('?')[0] ?? id);
    files.set(root, list);
  }
  const out = new Map<string, NoticePackage>();
  for (const [root, list] of files) {
    const pkg = JSON.parse(read(join(root, 'package.json'))) as {
      name?: string;
      version?: string;
      license?: string;
      private?: boolean;
    };
    if (pkg.private === true || pkg.name === undefined) continue;
    const key = `${pkg.name}@${pkg.version ?? ''}`;
    if (out.has(key)) continue;
    out.set(key, {
      name: pkg.name,
      version: pkg.version ?? '',
      license: pkg.license ?? 'UNKNOWN',
      root,
      files: list,
    });
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function licenseTexts(pkg: NoticePackage): string[] {
  const names = existsSync(pkg.root) ? readdirSync(pkg.root) : [];
  const texts = names
    .filter((n) => LICENSE_FILE.test(n))
    .sort()
    .map((n) => readFileSync(join(pkg.root, n), 'utf8').trim());
  if (texts.length > 0) return texts;
  for (const file of pkg.files) {
    if (!existsSync(file)) continue;
    const comment = LICENSE_COMMENT.exec(readFileSync(file, 'utf8'));
    if (comment !== null) return [comment[0]];
  }
  return [];
}

export function noticesText(packages: readonly NoticePackage[]): string {
  const rule = '-'.repeat(78);
  const head = [
    'Rollisle uses the following third-party software and fonts.',
    'Each entry gives the package, its version, its licence and the licence text or notice it ships.',
    '',
  ];
  const body = packages.flatMap((p) => {
    const texts = licenseTexts(p);
    return [
      rule,
      `${p.name} ${p.version}`,
      `License: ${p.license}`,
      '',
      ...(texts.length > 0 ? texts : [`See the ${p.license} licence.`]),
      '',
    ];
  });
  return [...head, ...body].join('\n');
}

/** Emits `third-party-notices.txt` at the root of a production build. */
export function thirdPartyNotices(): Plugin {
  return {
    name: 'rollisle-third-party-notices',
    apply: 'build',
    generateBundle(_options, bundle) {
      const ids = new Set<string>();
      for (const item of Object.values(bundle)) {
        if (item.type === 'chunk') for (const id of item.moduleIds) ids.add(id);
        // Fonts reach the bundle as assets from a package's CSS: their original file names point at the package.
        if (item.type === 'asset') for (const name of item.originalFileNames) ids.add(name);
      }
      for (const id of this.getModuleIds()) ids.add(id);
      this.emitFile({
        type: 'asset',
        fileName: NOTICES_FILE,
        source: noticesText(bundledPackages(ids)),
      });
    },
  };
}
