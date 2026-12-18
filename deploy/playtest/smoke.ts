/**
 * CI check of the playtest images and the deploy script (#58), run with both images built locally:
 *   node deploy/playtest/smoke.ts <image tag>
 * Covers: containers get healthy, the server uses Postgres, the page and matchmaking answer through Caddy, the room
 * socket opens, an update waits while a socket is open, the database container outlives updates, and the nightly
 * dump works.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { PROTOCOL_VERSION } from '../../packages/protocol/src/version.ts';

// CI maps the site to a high port (ci.yml): a runner may already hold 80 or 443.
const HOST = process.env['SMOKE_HOST'] ?? 'localhost';
const BASE = `http://${HOST}`;
const { APP_DIR, STATE_DIR } = process.env;
const tag = process.argv[2];
assert(APP_DIR !== undefined && STATE_DIR !== undefined && tag !== undefined);

function apply(next: string, reconfigure = false): string {
  writeFileSync(`${STATE_DIR}/pending`, `${next}\n`);
  writeFileSync(`${STATE_DIR}/pending-since`, `${Math.floor(Date.now() / 1000)}\n`);
  if (reconfigure) writeFileSync(`${STATE_DIR}/reconfigure`, ''); // what install.sh leaves after a compose change
  const out = execFileSync('bash', ['deploy/playtest/rollisle-deploy', 'apply'], {
    encoding: 'utf8',
    env: { ...process.env, IDLE_SEC: '3' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  console.log(out.trim());
  return out;
}

interface Seat {
  readonly processId: string;
  readonly roomId: string;
  readonly sessionId: string;
}

/**
 * Rooms admit only a guest session (#69): sign in the way the web client does. Better Auth refuses a
 * POST without an Origin in production, so send the one a browser on this site would.
 */
async function guestToken(): Promise<string> {
  const res = await fetch(`${BASE}/game/api/auth/sign-in/anonymous`, {
    method: 'POST',
    headers: { origin: BASE },
  });
  const body = await res.text();
  assert.equal(res.status, 200, body);
  const { token } = JSON.parse(body) as { token?: unknown };
  assert.equal(typeof token, 'string', body);
  return token as string;
}

async function openRoom(): Promise<WebSocket> {
  const res = await fetch(`${BASE}/game/matchmake/create/match`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await guestToken()}` },
    body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, seats: 4 }),
  });
  const body = await res.text();
  assert.equal(res.status, 200, body);
  console.log('matchmaking:', body);
  const raw = JSON.parse(body) as Partial<Seat> & { room?: Partial<Seat> };
  const processId = raw.processId ?? raw.room?.processId;
  const roomId = raw.roomId ?? raw.room?.roomId;
  const ws = new WebSocket(`ws://${HOST}/game/${processId}/${roomId}?sessionId=${raw.sessionId}`);
  await new Promise((resolve, reject) => {
    ws.addEventListener('message', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  return ws;
}

/** The page status. Right after a container is recreated Docker's port proxy can accept and drop a connection, so
 * a failed connection is tried again for up to 20 s; an HTTP error status is returned at once. */
async function pageStatus(): Promise<number> {
  for (let i = 0; ; i++) {
    try {
      return (await fetch(`${BASE}/`)).status;
    } catch (e) {
      if (i >= 20) throw e;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

function dbContainer(): string {
  return execFileSync(
    'docker',
    [
      'ps',
      '-q',
      '--filter',
      'label=com.docker.compose.project=rollisle',
      '--filter',
      'label=com.docker.compose.service=db',
    ],
    { encoding: 'utf8' },
  ).trim();
}

assert.match(apply(tag), /^running: /m);
// The server connected, applied the migrations and ran the restore (main.ts) before it listened.
const serverLog = execFileSync('docker', ['logs', 'rollisle-server-1'], {
  encoding: 'utf8',
  stdio: 'pipe',
});
assert.match(serverLog, /^restored \d+ matches/m, serverLog);
const db = dbContainer();
assert.notEqual(db, '');

const page = await fetch(`${BASE}/`);
assert.equal(page.status, 200);
const index = await page.text();
assert.match(index, /<div id="root">/);
// Links people open directly (invite, «Покликати друга», friend, league, checkout return) get the client page.
for (const path of [
  '/r/ABC123',
  '/r/ABC123?i=0123456789',
  '/c/0123456789',
  '/f/ABC123',
  '/league',
  '/shop/checkout/00000000-0000-4000-8000-000000000000',
]) {
  const res = await fetch(`${BASE}${path}`);
  assert.equal(res.status, 200, path);
  assert.equal(await res.text(), index, path);
  assert.equal(res.headers.get('cache-control'), 'no-cache', path);
}
// Anything else that is not a file stays 404: the client probes `/b/<build>/` with HEAD before it moves a tab
// there (net/bundle.ts), and a missing asset must not come back as HTML.
for (const path of ['/b/0123abc/', '/assets/missing.js', '/nope']) {
  assert.equal((await fetch(`${BASE}${path}`, { method: 'HEAD' })).status, 404, path);
}

const ws = await openRoom();
const next = `${tag}-next`;
for (const name of ['server', 'web']) {
  const image = `ghcr.io/rarpavel/rollisle-${name}`;
  execFileSync('docker', ['tag', `${image}:${tag}`, `${image}:${next}`]);
}
assert.match(apply(next), /^deferred: [1-9]/m);
ws.close();
await new Promise((resolve) => setTimeout(resolve, 2000));
assert.match(apply(next), /^running: .*-next$/m);

// A changed compose file with the running version also waits for an empty server.
const compose = `${APP_DIR}/compose.yml`;
const good = readFileSync(compose, 'utf8');
copyFileSync(compose, `${compose}.prev`);
writeFileSync(compose, `${good}# changed\n`);
const ws2 = await openRoom();
assert.match(apply(`${tag}-next`, true), /^deferred: [1-9]/m);
ws2.close();
await new Promise((resolve) => setTimeout(resolve, 2000));
assert.match(apply(`${tag}-next`, true), /^running: .*-next$/m);

// A changed compose file that cannot start: the script fails and the previous file runs again.
copyFileSync(compose, `${compose}.prev`);
const webImage = 'image: ghcr.io/rarpavel/rollisle-web:${IMAGE_TAG:?}\n';
assert(good.includes(webImage));
writeFileSync(compose, good.replace(webImage, `${webImage}    entrypoint: ['false']\n`));
assert.throws(() => apply(`${tag}-next`, true));
writeFileSync(compose, good);
assert.equal(await pageStatus(), 200);
(await openRoom()).close();

// A version that cannot start: the script fails and the previous one answers again.
for (const name of ['server', 'web']) {
  execFileSync('docker', ['build', '-q', '-t', `ghcr.io/rarpavel/rollisle-${name}:broken`, '-'], {
    input: `FROM ghcr.io/rarpavel/rollisle-${name}:${tag}\nENTRYPOINT ["false"]\n`,
  });
}
assert.throws(() => apply('broken'));
assert.equal(await pageStatus(), 200);
(await openRoom()).close();
// Updates and the failed one recreated only the game containers: the database is the same container.
assert.equal(dbContainer(), db);

const backups = `${STATE_DIR}/backups`;
const saved = execFileSync('bash', ['deploy/playtest/rollisle-backup'], {
  encoding: 'utf8',
  env: { ...process.env, BACKUP_DIR: backups },
  stdio: ['ignore', 'pipe', 'inherit'],
});
console.log(saved.trim());
const dumps = readdirSync(backups).filter((f) => /^rollisle-.*\.dump$/.test(f));
assert.equal(dumps.length, 1);
assert(statSync(`${backups}/${dumps[0]}`).size > 1000, 'the dump holds the schema');
console.log('playtest smoke: ok');
process.exit(0);
