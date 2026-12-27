#!/usr/bin/env node
// protected-changes.mjs: from a PR's file list (GitHub «List pull request files», JSON on stdin), prints each change
// that needs the human's consent, one per line: a committed protected file modified, removed or renamed away
// (.claude/hooks/protected-paths.mjs), or any change to the gate itself. Added files print nothing.
import { pathToFileURL } from 'node:url';
import { isGate, isProtected } from '../.claude/hooks/protected-paths.mjs';

/**
 * @param {readonly { filename: string, status: string, previous_filename?: string }[]} files
 * @returns {string[]}
 */
export function protectedChanges(files) {
  const out = [];
  for (const f of files) {
    if (isGate(f.filename) || (f.previous_filename !== undefined && isGate(f.previous_filename))) {
      out.push(`${f.status} ${f.filename} (the gate)`);
    } else if (
      f.status === 'renamed' &&
      f.previous_filename !== undefined &&
      isProtected(f.previous_filename)
    ) {
      out.push(`renamed ${f.previous_filename} -> ${f.filename}`);
    } else if (f.status !== 'added' && f.status !== 'copied' && isProtected(f.filename)) {
      out.push(`${f.status} ${f.filename}`);
    }
  }
  return out;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  for (const line of protectedChanges(JSON.parse(raw))) console.log(line);
}
