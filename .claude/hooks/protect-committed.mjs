#!/usr/bin/env node
// protect-committed.mjs: committed tests, golden replays, applied migrations and the
// reference engine are immutable for the agent. New files in those places are allowed.
// A human can bypass on purpose: ALLOW_PROTECTED_EDITS=1 claude
import { execFileSync } from 'node:child_process';
import path from 'node:path';

if (process.env.ALLOW_PROTECTED_EDITS === '1') process.exit(0);

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

let file;
try {
  const input = JSON.parse(raw);
  file = input?.tool_input?.file_path ?? input?.tool_input?.notebook_path ?? '';
} catch {
  process.stderr.write("Blocked: can't read hook input\n");
  process.exit(2);
}
if (!file) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const rel = path.relative(root, path.resolve(root, file)).split(path.sep).join('/');
if (rel.startsWith('..')) process.exit(0);

// Never editable (codegen output). Fill after scaffold.
const GENERATED = [];
// Immutable once committed.
const PROTECTED = [
  /\.(test|spec)\.[cm]?[jt]sx?$/,     // unit/e2e tests next to code
  /(^|\/)(test|tests|e2e)\//,          // test directories
  /(^|\/)golden\//,                    // golden replays (conformance)
  /(^|\/)migrations\//,                // applied DB migrations
  /^tools\/reference-engine\//,        // Python reference engine (R9-2)
];

if (GENERATED.some((re) => re.test(rel))) {
  process.stderr.write(`Blocked: ${rel} is generated. Edit the source and rerun codegen.\n`);
  process.exit(2);
}

if (PROTECTED.some((re) => re.test(rel))) {
  let committed = false;
  try {
    execFileSync('git', ['cat-file', '-e', `HEAD:${rel}`], { cwd: root, stdio: 'ignore' });
    committed = true;
  } catch {
    committed = false;
  }
  if (committed) {
    process.stderr.write(
      `Blocked: ${rel} is committed and protected (tests, golden replays, migrations, reference engine). ` +
        'Create a new file, or stop and ask the human.\n',
    );
    process.exit(2);
  }
}
process.exit(0);
