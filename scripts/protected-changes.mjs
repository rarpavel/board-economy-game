#!/usr/bin/env node
// protected-changes.mjs: checks a PR's changes to committed tests, snapshots and golden replays
// (.claude/hooks/protected-paths.mjs) against the consent lines in its description.
// stdin: {"files": GitHub «List pull request files», "body": the PR description}. Prints one line per change and
// exits 20 when none needs consent, 10 when every one is consented, 11 when one is not. (Exit 0 means it did not run
// its check, e.g. not started as the main module; the gate treats that as a failure.)
// A consent line names the human's decision (a card or a message, cmsg_…) and the files it covers:
//   protected-consent: cmsg_01ABC… path/one.test.ts path/two.png
// A renamed file is named by its old path.
import { pathToFileURL } from 'node:url';
import { needsConsent } from '../.claude/hooks/protected-paths.mjs';

const LINE = /^\s*(?:[-*]\s+)?protected-consent:\s*(cmsg_[A-Za-z0-9_-]+)\s+(.+?)\s*$/;

/**
 * Committed files the PR modifies, removes or renames away that need consent. Added, copied and renamed-in files pass.
 * @param {readonly { filename: string, status: string, previous_filename?: string }[]} files
 * @returns {{ file: string, change: string }[]}
 */
export function protectedChanges(files) {
  const out = [];
  for (const f of files) {
    if (
      f.status === 'renamed' &&
      f.previous_filename !== undefined &&
      needsConsent(f.previous_filename)
    ) {
      out.push({
        file: f.previous_filename,
        change: `renamed ${f.previous_filename} -> ${f.filename}`,
      });
    } else if (['modified', 'removed', 'changed'].includes(f.status) && needsConsent(f.filename)) {
      out.push({ file: f.filename, change: `${f.status} ${f.filename}` });
    }
  }
  return out;
}

/**
 * Files named on the description's consent lines, each with the decision id that covers it.
 * @param {string | null | undefined} body
 * @returns {Map<string, string>}
 */
export function consentedFiles(body) {
  const out = new Map();
  for (const line of (body ?? '').split(/\r?\n/)) {
    const m = LINE.exec(line);
    if (m === null) continue;
    const [, id = '', list = ''] = m;
    for (const file of list.split(/[\s,]+/))
      if (file !== '') out.set(file.replace(/^`|`$/g, ''), id);
  }
  return out;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const { files, body } = JSON.parse(raw);
  const changes = protectedChanges(files);
  const consent = consentedFiles(body);
  let missing = 0;
  for (const { file, change } of changes) {
    const id = consent.get(file);
    if (id === undefined) missing += 1;
    console.log(
      id === undefined ? `${change}: no consent line for ${file}` : `${change}: consent ${id}`,
    );
  }
  process.exitCode = changes.length === 0 ? 20 : missing === 0 ? 10 : 11;
}
