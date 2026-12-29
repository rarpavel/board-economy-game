/**
 * CI check of З830, run right after smoke.ts on the containers it left:  node deploy/playtest/deletions-smoke.ts
 * A player deleted after the dump stays deleted when the dump is restored, with the list of this machine and, as on
 * a new machine, with a list given by hand; the others stay signed in; a cut list changes nothing.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const BASE = `http://${process.env['SMOKE_HOST'] ?? 'localhost'}`;
const { STATE_DIR } = process.env;
assert(STATE_DIR !== undefined);
const BACKUP_DIR = `${STATE_DIR}/deletions-backups`;
const LIST = `${BACKUP_DIR}/deletions.list`;
const env = { ...process.env, BACKUP_DIR, BACKUP: `${import.meta.dirname}/rollisle-backup` };

function run(script: string, ...args: string[]): { status: number | null; out: string } {
  const r = spawnSync('bash', [`${import.meta.dirname}/${script}`, ...args], {
    encoding: 'utf8',
    env,
  });
  const out = r.stdout + r.stderr;
  console.log(out.trim());
  return { status: r.status, out };
}

function sql(statement: string): void {
  const filters = ['project=rollisle', 'service=db'].flatMap((l) => [
    '--filter',
    `label=com.docker.compose.${l}`,
  ]);
  const db = execFileSync('docker', ['ps', '-q', ...filters], { encoding: 'utf8' }).trim();
  execFileSync('docker', ['exec', db, 'psql', '-U', 'rollisle', '-d', 'rollisle', '-c', statement]);
}

async function guest(): Promise<string> {
  // Sign-ins are limited per address and smoke.ts has just made some: wait for the next free one.
  for (let i = 0; ; i++) {
    const res = await fetch(`${BASE}/game/api/auth/sign-in/anonymous`, {
      method: 'POST',
      headers: { origin: BASE },
    });
    if (res.status !== 429 || i >= 24) {
      assert.equal(res.status, 200);
      return ((await res.json()) as { token: string }).token;
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
}
async function signedIn(token: string): Promise<boolean> {
  const res = await fetch(`${BASE}/game/api/auth/get-session`, {
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 200);
  return (await res.json()) !== null;
}

rmSync(BACKUP_DIR, { recursive: true, force: true });
const [stays, goes] = [await guest(), await guest()];
assert.equal(run('rollisle-backup').status, 0);
const dump = readdirSync(BACKUP_DIR).find((f) => /^rollisle-.*\.dump$/.test(f));
assert(dump !== undefined);
const res = await fetch(`${BASE}/game/api/account/delete`, {
  method: 'POST',
  headers: { authorization: `Bearer ${goes}`, origin: BASE },
});
assert.deepEqual([res.status, await res.json()], [200, { deleted: 'now' }]);

// The machine still has its database: the restore takes the list from it.
const first = run('rollisle-deploy', 'restore', `${BACKUP_DIR}/${dump}`);
assert.equal(first.status, 0);
assert.match(first.out, /^deletions repeated: 1 players deleted again/m);
assert.deepEqual([await signedIn(stays), await signedIn(goes)], [true, false]);

// The restored database knows the deletion too, or the next restore would bring the player back.
assert.equal(run('rollisle-backup', 'deletions').status, 0);
const list = readFileSync(LIST, 'utf8');
assert.match(list, /^# rollisle deletions [1-9]\d*\n([A-Za-z0-9_-]+,[0-9TZ:-]+,deleted\n)+$/);

// A new machine: its database and disk know of no deletion, the list from R2 is the second argument.
sql('delete from deleted_users');
rmSync(LIST);
const given = `${BACKUP_DIR}/given.list`;
writeFileSync(given, list);
const second = run('rollisle-deploy', 'restore', `${BACKUP_DIR}/${dump}`, given);
assert.equal(second.status, 0);
assert.match(second.out, /^deletions repeated: 1 players deleted again/m);
assert.deepEqual([await signedIn(stays), await signedIn(goes)], [true, false]);

// A cut list stops the restore and the game goes on as it was.
writeFileSync(given, list.slice(0, -5));
const cut = run('rollisle-deploy', 'restore', `${BACKUP_DIR}/${dump}`, given);
assert.equal(cut.status, 1);
assert.match(cut.out, /nothing was changed/);
assert.deepEqual([await signedIn(stays), await signedIn(goes)], [true, false]);
console.log('deletions smoke: ok');
