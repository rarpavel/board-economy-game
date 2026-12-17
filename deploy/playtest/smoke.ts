/**
 * CI check of the playtest images and the deploy script (#58), run with both images built locally:
 *   node deploy/playtest/smoke.ts <image tag>
 * Covers: containers get healthy, the page and matchmaking answer through Caddy, the room socket opens, and an
 * update waits while a socket is open.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { PROTOCOL_VERSION } from '../../packages/protocol/src/version.ts';

// CI maps the site to a high port (ci.yml): a runner may already hold 80 or 443.
const HOST = process.env['SMOKE_HOST'] ?? 'localhost';
const BASE = `http://${HOST}`;
const { APP_DIR, STATE_DIR } = process.env;
const tag = process.argv[2];
assert(APP_DIR !== undefined && STATE_DIR !== undefined && tag !== undefined);

function apply(next: string): string {
  writeFileSync(`${STATE_DIR}/pending`, `${next}\n`);
  writeFileSync(`${STATE_DIR}/pending-since`, `${Math.floor(Date.now() / 1000)}\n`);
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

assert.match(apply(tag), /^running: /m);

const page = await fetch(`${BASE}/`);
assert.equal(page.status, 200);
assert.match(await page.text(), /<div id="root">/);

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

// A version that cannot start: the script fails and the previous one answers again.
for (const name of ['server', 'web']) {
  execFileSync('docker', ['build', '-q', '-t', `ghcr.io/rarpavel/rollisle-${name}:broken`, '-'], {
    input: `FROM ghcr.io/rarpavel/rollisle-${name}:${tag}\nENTRYPOINT ["false"]\n`,
  });
}
assert.throws(() => apply('broken'));
assert.equal((await fetch(`${BASE}/`)).status, 200);
(await openRoom()).close();
console.log('playtest smoke: ok');
process.exit(0);
