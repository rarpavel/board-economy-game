#!/usr/bin/env node
// protect-committed.mjs: committed tests, reference snapshots, golden replays, applied migrations and the
// reference engine are immutable for the agent. New files in those places are allowed. The list is shared with CI
// («Protected changes»), which holds a PR that changes a committed test, snapshot or golden replay without a consent line.
// A human can bypass on purpose: ALLOW_PROTECTED_EDITS=1 claude
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { isProtected } from './protected-paths.mjs';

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
if (GENERATED.some((re) => re.test(rel))) {
  process.stderr.write(`Blocked: ${rel} is generated. Edit the source and rerun codegen.\n`);
  process.exit(2);
}

if (isProtected(rel)) {
  let committed = false;
  try {
    execFileSync('git', ['cat-file', '-e', `HEAD:${rel}`], { cwd: root, stdio: 'ignore' });
    committed = true;
  } catch {
    committed = false;
  }
  if (committed) {
    process.stderr.write(
      `Blocked: ${rel} is committed and protected (tests, snapshots, golden replays, migrations, reference engine). ` +
        'Create a new file, or stop and ask the human.\n',
    );
    process.exit(2);
  }
}
process.exit(0);
