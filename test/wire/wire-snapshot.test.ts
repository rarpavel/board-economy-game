/**
 * Tech-lead audit r3 M3: a tab opened before a deploy keeps its old schemas, which are strict. A new key in a message
 * that already exists makes the old client drop that message whole («dropped a malformed…»), and a new key from a new
 * client makes the old server reject it, while PROTOCOL_VERSION stays the same and nothing answers 426.
 *
 * `test/wire/v<PROTOCOL_VERSION>.json` holds the JSON Schema of every room message at that version. An entry never changes:
 * a change to an existing message needs a PROTOCOL_VERSION bump (a new file); a new message is added to the file.
 * `UPDATE_WIRE=1 pnpm exec vitest run --dir test wire` adds new messages and starts the file of a new
 * version; it never rewrites an entry that is already there.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { wireSchemas, type WireSchemas } from '../../packages/protocol/src/wire.ts';
import { PROTOCOL_VERSION } from '../../packages/protocol/src/version.ts';

const file = new URL(`./v${PROTOCOL_VERSION}.json`, import.meta.url);
const current = wireSchemas();
const saved: WireSchemas = existsSync(file)
  ? (JSON.parse(readFileSync(file, 'utf8')) as WireSchemas)
  : {};

if (process.env['UPDATE_WIRE'] === '1') {
  const merged: WireSchemas = { ...saved };
  for (const [name, schema] of Object.entries(current))
    if (!(name in merged)) merged[name] = schema;
  const sorted = Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`);
  Object.assign(saved, merged);
}

describe(`wire snapshot of protocol ${PROTOCOL_VERSION} (tech-lead audit r3 M3)`, () => {
  it('exists for the current PROTOCOL_VERSION', () => {
    expect(existsSync(file), `no test/wire/v${PROTOCOL_VERSION}.json: run UPDATE_WIRE=1`).toBe(
      true,
    );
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
