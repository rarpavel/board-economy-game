/**
 * CI check of the playtest images and the deploy script (#58), run with both images built locally:
 *   node deploy/playtest/smoke.ts <image tag>
 * Covers: containers get healthy, the server uses Postgres, the page and matchmaking answer through Caddy, the room
 * socket opens; an update starts the new version in the other slot without closing open sockets (ADR 0009): new
 * matches land on it, a join of an old match reaches the old slot through the new one, the old slot drains and is
 * removed; a changed compose file waits for an empty server, a broken one or a broken version leaves the running one,
 * the database container outlives updates, and the nightly dump works and restores (`rollisle-deploy restore`) with
 * another connection holding the database, the guests still signed in and live matches of the dump ended.
 */
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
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

/**
 * `apply` that keeps this process answering: an open socket must reply to the room's pings while the update runs,
 * or the server drops it (a test artifact, not the update).
 */
async function applyLive(
  next: string,
  env: Record<string, string> = {},
  sameWait = false, // the timer again for the same wait: pending-since stays
): Promise<string> {
  writeFileSync(`${STATE_DIR}/pending`, `${next}\n`);
  if (!sameWait) writeFileSync(`${STATE_DIR}/pending-since`, `${Math.floor(Date.now() / 1000)}\n`);
  const { stdout } = await promisify(execFile)(
    'bash',
    ['deploy/playtest/rollisle-deploy', 'apply'],
    {
      encoding: 'utf8',
      env: { ...process.env, IDLE_SEC: '3', ...env },
    },
  );
  console.log(stdout.trim());
  return stdout;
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

interface OpenRoom {
  readonly ws: WebSocket;
  readonly roomId: string;
}

/** Guests by role: sign-ins are rate limited per IP (#70), so the test makes three and reuses them. */
const guests = new Map<string, Promise<string>>();
function guest(name: string): Promise<string> {
  let token = guests.get(name);
  if (token === undefined) {
    token = guestToken();
    guests.set(name, token);
  }
  return token;
}

/** Creates a match (or joins one by id) through Caddy and opens its socket. */
async function openRoom(joinId?: string, who = 'host'): Promise<OpenRoom> {
  const path = joinId === undefined ? 'create/match' : `joinById/${joinId}`;
  const res = await fetch(`${BASE}/game/matchmake/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await guest(who)}` },
    // A join by id names the same match in its options, as the client's rejoin does.
    body: JSON.stringify(
      joinId === undefined
        ? { protocolVersion: PROTOCOL_VERSION, seats: 4 }
        : { protocolVersion: PROTOCOL_VERSION, matchId: joinId },
    ),
  });
  const body = await res.text();
  assert.equal(res.status, 200, body);
  console.log('matchmaking:', body);
  const raw = JSON.parse(body) as Partial<Seat> & { room?: Partial<Seat> };
  const processId = raw.processId ?? raw.room?.processId;
  const roomId = raw.roomId ?? raw.room?.roomId;
  assert(roomId !== undefined, body);
  const ws = new WebSocket(`ws://${HOST}/game/${processId}/${roomId}?sessionId=${raw.sessionId}`);
  await new Promise((resolve, reject) => {
    ws.addEventListener('message', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  return { ws, roomId };
}

/** The slot that owns a match, from `matches` (packages/server/src/db/schema.ts). */
function ownerOf(roomId: string): string {
  assert.match(roomId, /^[0-9a-f-]{36}$/);
  return execFileSync(
    'docker',
    [
      'exec',
      dbContainer(),
      'psql',
      '-U',
      'rollisle',
      '-d',
      'rollisle',
      '-tAc',
      `select owner_machine from matches where id = '${roomId}'`,
    ],
    { encoding: 'utf8' },
  ).trim();
}

function running(service: string): boolean {
  return (
    execFileSync(
      'docker',
      [
        'ps',
        '-q',
        '--filter',
        'status=running',
        '--filter',
        'label=com.docker.compose.project=rollisle',
        '--filter',
        `label=com.docker.compose.service=${service}`,
      ],
      { encoding: 'utf8' },
    ).trim() !== ''
  );
}

/** A copy of an image under another tag; `extra` adds Dockerfile lines (a changed Caddyfile, a broken start). */
function retag(name: 'server' | 'web', from: string, to: string, extra = ''): void {
  const image = `ghcr.io/rarpavel/rollisle-${name}`;
  execFileSync('docker', ['build', '-q', '-t', `${image}:${to}`, '-'], {
    input: `FROM ${image}:${from}\n${extra}`,
  });
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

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

// The first run on a machine (no slot yet) starts everything, like a changed compose file.
assert.match(apply(tag), /^running: .* in server-a/m);
// The server connected, applied the migrations and ran the restore (main.ts) before it listened.
const serverLog = execFileSync('docker', ['logs', 'rollisle-server-a-1'], {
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
// The phone check (docs/release/phone-check.md) is a page of its own beside the client.
const phoneCheck = await fetch(`${BASE}/phone-check/`);
assert.equal(phoneCheck.status, 200);
assert.match(await phoneCheck.text(), /src="\/phone-check\/assets\/[^"]+\.js"/);
// З601: the page and its script come as the brotli copies made at the image build, as they were built.
const script = /src="(\/assets\/[^"]+\.js)"/.exec(index)?.[1];
assert(script !== undefined, 'the page has no script');
for (const path of ['/', script]) {
  const br = await fetch(`${BASE}${path}`, { headers: { 'accept-encoding': 'gzip, br' } });
  assert.equal(br.headers.get('content-encoding'), 'br', path);
  const plain = await fetch(`${BASE}${path}`, { headers: { 'accept-encoding': 'identity' } });
  assert.equal(plain.headers.get('content-encoding'), null, path);
  assert.equal(await br.text(), await plain.text(), path);
}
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
for (const path of ['/b/0123abc/', `/b/${'0'.repeat(40)}/`, '/assets/missing.js', '/nope']) {
  const res = await fetch(`${BASE}${path}`, { method: 'HEAD' });
  assert.equal(res.status, 404, path);
  // З601: a browser must not keep «not found» for a year.
  assert.doesNotMatch(res.headers.get('cache-control') ?? '', /immutable/, path);
}
// The drain route is not reachable from outside.
assert.equal((await fetch(`${BASE}/game/internal/drain`, { method: 'POST' })).status, 404);

// An update while a match is open (ADR 0009). The next web image has a changed Caddyfile, so Caddy reloads too.
const old = await openRoom(undefined, 'old');
assert.equal(ownerOf(old.roomId), 'server-a');
const next = `${tag}-next`;
retag('server', tag, next);
retag('web', tag, next, 'RUN echo "# next" >> /etc/caddy/Caddyfile\n');
assert.match(await applyLive(next), /^running: .*-next in server-b$/m);
assert.match(readFileSync(`${STATE_DIR}/site/Caddyfile`, 'utf8'), /# next\n$/);
assert.equal(readFileSync(`${STATE_DIR}/current`, 'utf8').trim(), next);
// A tab opened before the update still loads the lazy chunks of its build (N2): an asset only the previous release
// has comes from there, and one that no release has stays 404.
writeFileSync(`${STATE_DIR}/site/releases/${tag}/assets/smoke-old-build.js`, 'old build\n');
const oldChunk = await fetch(`${BASE}/assets/smoke-old-build.js`);
assert.equal(oldChunk.status, 200);
assert.equal(await oldChunk.text(), 'old build\n');
assert.match(oldChunk.headers.get('cache-control') ?? '', /immutable/);
assert.equal((await fetch(`${BASE}/assets/missing.js`, { method: 'HEAD' })).status, 404);
// The open socket survived the new slot, the reload and the drain.
await sleep(1000);
assert.equal(old.ws.readyState, WebSocket.OPEN);
// New matches go to the new slot once Caddy sees the old one draining (health check every 3 s).
await sleep(4000);
const fresh = await openRoom();
assert.equal(ownerOf(fresh.roomId), 'server-b');
// Joining the old match lands on the new slot first: it forwards the matchmaking and Caddy replays the socket. The
// host comes back from a second tab (a join by id needs a seat in the match; the newest socket wins).
const joined = await openRoom(old.roomId, 'old');
assert.equal(joined.roomId, old.roomId);
assert(running('server-a'), 'the old slot keeps its match');
// The old slot exits once its last room is gone; the next run removes it.
old.ws.close();
joined.ws.close();
fresh.ws.close();
for (let i = 0; running('server-a'); i++) {
  assert(i < 60, 'the old slot did not drain');
  await sleep(1000);
}
assert.match(apply(next), /^server-a finished its matches; removing it$/m);
assert.equal(readFileSync(`${STATE_DIR}/slot-a`, 'utf8').trim(), '');

// Only a commit sha and the one flag get through (exit 2, before any pull); the forced command of the deploy key
// passes the same and nothing else.
const sha = '0'.repeat(40);
for (const args of [
  ['deploy', sha, '--later'],
  ['deploy', 'abc', '--now'],
]) {
  assert.throws(
    () => execFileSync('bash', ['deploy/playtest/rollisle-deploy', ...args], { stdio: 'ignore' }),
    (e: { status?: number }) => e.status === 2,
  );
}
const fakeBin = `${STATE_DIR}/fake-bin`;
mkdirSync(fakeBin, { recursive: true });
writeFileSync(`${fakeBin}/sudo`, '#!/bin/sh\nprintf \'%s\\n\' "$*"\n', { mode: 0o755 });
const forcedCommand = (command: string): string =>
  execFileSync('bash', ['deploy/playtest/rollisle-deploy-ssh'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      SSH_ORIGINAL_COMMAND: command,
      PATH: `${fakeBin}:${process.env['PATH']}`,
    },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
assert.equal(forcedCommand(`deploy ${sha}`), `-n /usr/local/sbin/rollisle-deploy deploy ${sha}\n`);
assert.equal(
  forcedCommand(`deploy ${sha} --now`),
  `-n /usr/local/sbin/rollisle-deploy deploy ${sha} --now\n`,
);
assert.equal(forcedCommand('slo'), '-n /usr/local/sbin/rollisle-slo print\n');
for (const command of [
  'slo sample',
  `deploy ${sha} --now;id`,
  `deploy ${sha}  --now`,
  `deploy ${sha} --later`,
]) {
  assert.throws(() => forcedCommand(command), command);
}

// The error-budget samples (#128): the site answers and the running slot gives its counters, numbers only.
const slo = (verb: string, url = `${BASE}`): string =>
  execFileSync('bash', ['deploy/playtest/rollisle-slo', verb], {
    encoding: 'utf8',
    env: { ...process.env, SLO_URL: url },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
slo('sample');
// CPU is a share of the time between two samples, which are written in whole seconds.
await new Promise((r) => setTimeout(r, 2000));
slo('sample', 'http://localhost:1');
const samples = slo('print');
assert.match(samples, /^up\t\d+\t1$/m);
assert.match(samples, /^up\t\d+\t0$/m);
assert.match(samples, /^srv\t\d+\t[0-9a-f]+\t\d+\t\d+\t\d+\t0\.005=\d+,.*\+Inf=\d+$/m);
// How full the server is (З881): a running slot, its capacity, and from the second sample on the CPU of the slot and
// of the database, read from the real cgroup files.
assert.match(
  samples,
  /^cap\t\d+\t0\t\d+\t[1-9]\d*\t\d+\t\d+\t\d+\t[1-9]\d*\t[1-9]\d*\t\d+\t0\t[01]\t0$/m,
  samples,
);
// Inside the Docker networks only.
assert.equal((await fetch(`${BASE}/game/metrics`)).status, 404);

// A changed compose file waits for an empty server, then restarts everything once.
const compose = `${APP_DIR}/compose.yml`;
const good = readFileSync(compose, 'utf8');
copyFileSync(compose, `${compose}.prev`);
writeFileSync(compose, `${good}# changed\n`);
const busy = await openRoom();
assert.match(apply(next, true), /^deferred: [1-9]/m);
busy.ws.close();
// The server notices closed sockets on its own schedule: wait for it to report empty, as the deploy timer does.
let restarted = apply(next, true);
for (let i = 0; /^deferred: /m.test(restarted); i++) {
  assert(i < 30, `the server did not empty: ${restarted}`);
  await sleep(1000);
  restarted = apply(next, true);
}
assert.match(restarted, /^running: .*-next in server-b \(new compose.yml\)$/m);
assert(!existsSync(`${compose}.prev`));

// New server settings from the deploy (`env`): the same version starts again in the other slot.
const setEnv = (input: string): string =>
  execFileSync('bash', ['deploy/playtest/rollisle-deploy', 'env'], { encoding: 'utf8', input });
assert.match(setEnv('SENTRY_ENVIRONMENT=smoke\n'), /^server settings: SENTRY_ENVIRONMENT$/m);
assert.match(setEnv('SENTRY_ENVIRONMENT=smoke\n'), /^server settings unchanged$/m);
assert.throws(() => setEnv('DATABASE_URL=postgres://x\n'));
assert.match(apply(next), /^running: .*-next in server-a$/m);
assert(!existsSync(`${STATE_DIR}/reroll`));
for (let i = 0; i < 30 && running('server-b'); i++) await sleep(1000);
assert(!running('server-b'), 'server-b drains after the reroll');

// A changed compose file that cannot start: the script fails and the previous file runs again.
copyFileSync(compose, `${compose}.prev`);
const webImage = 'image: caddy:2.11-alpine';
assert(good.includes(webImage));
writeFileSync(compose, good.replace(webImage, `${webImage}\n    entrypoint: ['false']`));
assert.throws(() => apply(next, true));
writeFileSync(compose, good);
assert.equal(await pageStatus(), 200);
(await openRoom()).ws.close();

// A version that cannot start: the script fails and the running one stays.
retag('server', tag, 'broken', 'ENTRYPOINT ["false"]\n');
retag('web', tag, 'broken');
assert.throws(() => apply('broken'));
assert.equal(readFileSync(`${STATE_DIR}/current`, 'utf8').trim(), next);
assert.equal(await pageStatus(), 200);
(await openRoom()).ws.close();
// Updates and the failed ones recreated only the game containers: the database is the same container.
assert.equal(dbContainer(), db);

// Tech-lead audit r3 H1: while the slot before the running one still finishes a match, the next version waits and,
// past DEFER_ALERT_SEC, alerts once. An urgent one (`deploy <sha> --now`, a rollback) stops that slot instead: its
// matches are saved and the running slot takes them over.
const held = await openRoom(undefined, 'old'); // rooms are rate limited per user (#70): host has made 4
assert.equal(ownerOf(held.roomId), 'server-a');
const second = `${tag}-second`;
retag('server', tag, second);
retag('web', tag, second);
assert.match(await applyLive(second), /^running: .*-second in server-b$/m);
const urgent = `${tag}-urgent`;
retag('server', tag, urgent);
retag('web', tag, urgent);
const alerts = `${STATE_DIR}/alerts.log`;
writeFileSync(`${STATE_DIR}/fake-alert`, `#!/bin/sh\necho "$@" >> '${alerts}'\n`, { mode: 0o755 });
const alerting = { ALERT: `${STATE_DIR}/fake-alert`, DEFER_ALERT_SEC: '0' };
assert.match(await applyLive(urgent, alerting), /^deferred: server-a still finishes/m);
assert.match(await applyLive(urgent, alerting, true), /^deferred: server-a still finishes/m);
assert.equal(
  readFileSync(alerts, 'utf8').match(/^ops\.deploy .*waits for over/gm)?.length,
  1,
  'a held-back update alerts once',
);
assert(running('server-a'), 'a plain update does not stop a slot with a match');
writeFileSync(`${STATE_DIR}/urgent`, ''); // what `deploy <sha> --now` leaves before it applies
const forced = await applyLive(urgent);
assert.match(forced, /^urgent: stopping server-a now/m);
assert.match(forced, /^running: .*-urgent in server-a$/m);
assert(!existsSync(`${STATE_DIR}/urgent`), 'only that version was urgent');
// The stop is the SIGTERM path: the socket closes with the shutdown code. This lobby never started, so nothing of it
// is stored; how a started match is saved and taken over is covered by test:kill9 and the recovery tests.
await new Promise((resolve) => {
  if (held.ws.readyState === WebSocket.CLOSED) resolve(undefined);
  else held.ws.addEventListener('close', resolve, { once: true });
});
assert.equal(readFileSync(`${STATE_DIR}/slot-a`, 'utf8').trim(), urgent);
for (let i = 0; i < 30 && running('server-b'); i++) await sleep(1000);
assert(!running('server-b'), 'server-b drains after the urgent update');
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

// The dump goes back in place of the database (docs/ops/disaster-recovery.md): one command, under the deploy lock,
// with another connection holding the database (Grafana's role does that), and the guests stay signed in.
const session = async (): Promise<unknown> => {
  const res = await fetch(`${BASE}/game/api/auth/get-session`, {
    headers: { authorization: `Bearer ${await guest('host')}` },
  });
  assert.equal(res.status, 200);
  return res.json();
};
assert.notEqual(await session(), null, 'the guest is signed in before the restore');
const live = await openRoom();
const holder = execFile('docker', [
  'exec',
  dbContainer(),
  'psql',
  '-U',
  'rollisle',
  '-d',
  'rollisle',
  '-c',
  'select pg_sleep(600)',
]);
await sleep(1000);
const restored = execFileSync(
  'bash',
  ['deploy/playtest/rollisle-deploy', 'restore', `${backups}/${dumps[0]}`],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
);
console.log(restored.trim());
holder.kill();
live.ws.close();
assert.match(restored, /^restore check: /m);
assert.match(restored, /^ended [0-9]+ matches that were live in the dump$/m);
assert.match(restored, /^running: .* on the restored database$/m);
assert.equal(await pageStatus(), 200);
assert.notEqual(await session(), null, 'the guest is still signed in after the restore');
assert.equal(
  ownerOf(live.roomId),
  '',
  'a match created after the dump is not in the restored database',
);
(await openRoom()).ws.close();
// A dump that does not restore changes nothing.
writeFileSync(`${backups}/broken.dump`, 'not a dump');
assert.throws(() =>
  execFileSync('bash', ['deploy/playtest/rollisle-deploy', 'restore', `${backups}/broken.dump`], {
    stdio: ['ignore', 'inherit', 'inherit'],
  }),
);
assert.equal(await pageStatus(), 200);
assert.notEqual(await session(), null);
console.log('playtest smoke: ok');
process.exit(0);
