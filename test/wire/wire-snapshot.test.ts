/**
 * Tech-lead audit r3 M3: a tab opened before a deploy keeps its old schemas, which are strict. A new key in a message
 * that already exists makes the old client drop that message whole («dropped a malformed…»), and a new key from a new
 * client makes the old server reject it, while PROTOCOL_VERSION stays the same and nothing answers 426.
 *
 * `test/wire/v<PROTOCOL_VERSION>/<message>.json` holds the JSON Schema of each room message at that version (the name
 * URI-encoded), one file per message (tech-lead audit r4 M2): a new message is a new file, which passes «Protected
 * changes» by itself, while a changed or removed one needs the human's consent there. A file never changes: a change to
 * an existing message needs a PROTOCOL_VERSION bump (a new folder). `UPDATE_WIRE=1 pnpm exec vitest run --dir test wire`
 * adds the files of new messages and starts the folder of a new version; it never rewrites a file that is already there
 * (.prettierignore leaves them as written).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { wireSchemas, type WireSchemas } from '../../packages/protocol/src/wire.ts';
import { PROTOCOL_VERSION } from '../../packages/protocol/src/version.ts';

// Plain paths, not file URLs: a URL would decode the %3A of a name back to `:`.
const dir = fileURLToPath(new URL(`./v${PROTOCOL_VERSION}`, import.meta.url));
const fileOf = (name: string): string => join(dir, `${encodeURIComponent(name)}.json`);
const current = wireSchemas();

const read = (): WireSchemas =>
  existsSync(dir)
    ? Object.fromEntries(
        readdirSync(dir)
          .filter((f) => f.endsWith('.json'))
          .map((f) => [
            decodeURIComponent(f.slice(0, -'.json'.length)),
            JSON.parse(readFileSync(join(dir, f), 'utf8')) as unknown,
          ]),
      )
    : {};

if (process.env['UPDATE_WIRE'] === '1') {
  mkdirSync(dir, { recursive: true });
  const known = read();
  for (const [name, schema] of Object.entries(current))
    if (!(name in known)) writeFileSync(fileOf(name), `${JSON.stringify(schema, null, 2)}\n`);
}
const saved = read();

describe(`wire snapshot of protocol ${PROTOCOL_VERSION} (tech-lead audit r3 M3)`, () => {
  it('exists for the current PROTOCOL_VERSION', () => {
    expect(
      Object.keys(saved).length,
      `no test/wire/v${PROTOCOL_VERSION}/: run UPDATE_WIRE=1`,
    ).toBeGreaterThan(0);
  });

  it.each(Object.keys(saved))(
    '%s is unchanged (a change needs a PROTOCOL_VERSION bump)',
    (name) => {
      expect(current[name], `${name} was removed`).toBeDefined();
      expect(current[name]).toEqual(saved[name]);
    },
  );

  it('every message is in the snapshot', () => {
    const missing = Object.keys(current).filter((name) => !(name in saved));
    expect(missing, 'new messages: run UPDATE_WIRE=1 to add them').toEqual([]);
  });
});
