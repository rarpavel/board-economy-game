/**
 * Entry point: `pnpm --filter @rollisle/server start` (PORT, default 2567). With DATABASE_URL every match is saved
 * (#63) and survives a restart (#64): migrations run, live matches of this machine are rebuilt before the server
 * listens, leases are renewed, and SIGTERM hands every match over. Without it (local play, e2e) matches live in
 * memory only. Guests (#69): Better Auth on /api/auth, users in the same database (in memory without it);
 * BETTER_AUTH_SECRET, WEB_ORIGIN and BETTER_AUTH_URL come only from the environment (.env.example).
 * Deploys (#72): `/healthz` for the Fly check; `POST /internal/drain` (INTERNAL_TOKEN) makes this machine refuse new
 * matches and exit once its matches end; on Fly (FLY_MACHINE_ID) requests for a match of another machine are replayed,
 * on the VPS (INSTANCE_ID, INSTANCE_PEERS: two server containers behind Caddy, ADR 0009) they are forwarded.
 * Metrics (#74): with METRICS_PORT set, Prometheus metrics on that port at /metrics (internal, not routed publicly).
 * Errors (#74): with SENTRY_DSN set, caught errors and the ops events go to Sentry, scrubbed of personal data.
 */
import { devProgressFromEnv } from './meta/dev-level.ts';
import { randomBytes } from 'node:crypto';
import { createAuth, OTP_EXPIRES_SEC } from './auth/auth.ts';
import { emailSenderFromEnv, withOutageReport } from './auth/email-sender.ts';
import {
  devEmailCodesFromEnv,
  devEmailSender,
  loginsOf,
  socialLoginsFromEnv,
  type EmailSender,
} from './auth/logins.ts';
import { billingFakeFromEnv, shopEnabledFromEnv } from './shop/billing.ts';
import { FakeBillingProvider } from './shop/fake-billing.ts';
import { PgAnalytics } from './analytics/analytics.ts';
import { metaEventHooks } from './analytics/meta-events.ts';
import { roomAnalytics } from './analytics/room-events.ts';
import { startMetaWorker } from './meta/worker.ts';
import { startRetention } from './retention/runner.ts';
import { connect } from './db/client.ts';
import { migrateDb } from './db/migrate.ts';
import { PgMatchStore } from './db/pg-store.ts';
import { blockedAmong } from './friends/friends.ts';
import { peerWaitingCodes } from './friends/room-invites.ts';
import { claimCallFriend } from './invites/invites.ts';
import { PgLedgerStore } from './ledger/store.ts';
import { PgFirstGameStore } from './accounts/first-game.ts';
import { PgRateLimitStore, RATE_LIMIT_KEEP_MS } from './db/rate-limit-store.ts';
import { ipPolicy, MemoryRateLimitStore, type RateLimitStore } from './rate-limit.ts';
import { MatchRoom, roomCodes } from './match-room.ts';
import { StorageHealth } from './persistence.ts';
import { restoreMatch, restoreMatches, shutdown, startLeaseRenewal } from './recovery.ts';
import {
  codeStartedElsewhere,
  ownersOfUserMatches,
  ownersOfWaitingRooms,
  routeByCode,
  routeById,
} from './db/matches-repo.ts';
import { DeployDrain } from './deploy/drain.ts';
import { installOpsRoutes } from './deploy/ops-http.ts';
import {
  FORWARDED_HEADER,
  installRouting,
  MATCH_ID,
  relayTargetOf,
  type ClaimOutcome,
} from './deploy/routing.ts';
import {
  forwardRematch,
  onceForResultsRoom,
  parseRematchBody,
} from './deploy/rematch-elsewhere.ts';
import {
  askPeerReturn,
  type PeerReturn,
  forwardMatchmaking,
  INSTANCE_ID,
  peersFromEnv,
  relayHttp,
} from './deploy/forward.ts';
import { matchMaker } from '@colyseus/core';
import { createGameServer, type GameServerOptions } from './server.ts';
import { vapidFromEnv, webPushTransport } from './push/transport.ts';
import { pushSender } from './push/push.ts';
import { startWeeklyPush } from './push/weekly.ts';
import { leaguePointsOfMatch } from './meta/league-store.ts';
import { aliasKey, deriveAliasKey } from './accounts/minor-alias.ts';
import { deviceKey } from './device.ts';
import { derivedGoalsKey, derivedVapid } from './derived-keys.ts';
import { createExporter, serveMetrics } from './observability/prometheus.ts';
import { flushSentry, initSentry, reportOps } from './observability/sentry.ts';
import { ServerBuild } from '@rollisle/protocol';

/** How often the process checks that the storage answers (D91: no new matches while it does not). */
const HEALTH_CHECK_MS = 5000;

const port = Number(process.env['PORT'] ?? 2567);
// #65: the kill -9 test runs room time faster; never in production.
const scale = Number(process.env['ROOM_TIME_SCALE'] ?? '1');
if (scale !== 1) {
  if (process.env['NODE_ENV'] === 'production' || !(scale > 0 && scale <= 1)) {
    throw new Error('ROOM_TIME_SCALE is a test knob: 0 < scale <= 1, not in production');
  }
  const t0 = Date.now();
  MatchRoom.now = () => t0 + Math.floor((Date.now() - t0) / scale);
  MatchRoom.timeScale = scale;
}
const env = (name: string): string | null => {
  const v = process.env[name];
  return v === undefined || v === '' ? null : v;
};
const flyMachineId = env('FLY_MACHINE_ID');
// ADR 0009: on the VPS each server container names itself (its Docker service name) and the containers it routes to.
const vpsInstance = flyMachineId === null ? env('INSTANCE_ID') : null;
if (vpsInstance !== null && !INSTANCE_ID.test(vpsInstance)) {
  throw new Error('INSTANCE_ID must be a Docker service name (a-z, 0-9, -)');
}
const instanceId = flyMachineId ?? vpsInstance;
const machineId = instanceId ?? 'local';
const databaseUrl = process.env['DATABASE_URL'];
const hasDatabase = databaseUrl !== undefined && databaseUrl !== '';
// #72: the deploy sets the git SHA; it goes into matches, Sentry releases and the `build` message.
const serverBuild = env('SERVER_BUILD') ?? 'dev';
// Clients build `/b/<build>/` from it, so only a git SHA or `dev` goes out; anything else is logged, not fatal.
if (ServerBuild.safeParse(serverBuild).success) MatchRoom.serverBuild = serverBuild;
else console.warn('SERVER_BUILD is not a git SHA: clients are told `dev`');
let secret = env('BETTER_AUTH_SECRET');
if (secret === null) {
  // Stored guests need a stable secret; in-memory guests die with the process, so a fresh one is enough.
  if (hasDatabase) throw new Error('BETTER_AUTH_SECRET is not set');
  console.warn('BETTER_AUTH_SECRET is not set: guests last until this process stops');
  secret = randomBytes(32).toString('base64url');
}
// A rotation (docs/ops/secrets.md): tokens of the previous secret still sign in, and the derived keys keep their
// seed (KEYS_SECRET, pinned to the old secret by install.sh) so device hashes, goals and web push stay as they were.
const previousSecret = env('BETTER_AUTH_SECRET_PREVIOUS');
const keysSecret = env('KEYS_SECRET') ?? secret;
// D431: aliases of 13–17 players, the same on every slot and after a restart.
aliasKey.key = deriveAliasKey(keysSecret);
const sentryDsn = env('SENTRY_DSN');
if (sentryDsn !== null) {
  initSentry({
    dsn: sentryDsn,
    release: serverBuild,
    environment: env('SENTRY_ENVIRONMENT') ?? 'production',
  });
}
const db: ReturnType<typeof connect> | null = hasDatabase ? connect(databaseUrl) : null;
const webOrigin = env('WEB_ORIGIN');
// #114: weekly goals read GOALS_KEY; without one, a key of its own from the auth secret (derived-keys.ts).
if (hasDatabase && env('GOALS_KEY') === null)
  process.env['GOALS_KEY'] = derivedGoalsKey(keysSecret);
// #70: limits shared through the database; one process without it keeps them in memory.
const limits: RateLimitStore =
  db !== null ? new PgRateLimitStore(db.db) : new MemoryRateLimitStore();
const prune = (): void => {
  const now = Date.now();
  if (limits instanceof MemoryRateLimitStore) limits.prune(now, RATE_LIMIT_KEEP_MS);
  else if (limits instanceof PgRateLimitStore)
    limits
      .prune(now)
      .catch((e: unknown) => console.error('rate limit prune failed', (e as Error).message));
};
setInterval(prune, 60 * 60_000).unref();
// #109: the providers whose keys are set (#209). Email codes need a sender: EMAIL_* (Postmark, #209) wherever it is
// set; without it only local play and e2e get one that writes the code to the log, production has no email login.
// e2e (#237): DEV_EMAIL_CODES=1 keeps the last code per address for /dev/last-email-code; throws in production.
const devEmailCodes = devEmailCodesFromEnv(process.env);
// e2e (#112): DEV_PROGRESS=1 serves POST /dev/level; throws in production.
const devProgress = devProgressFromEnv(process.env);
const configuredSender = emailSenderFromEnv(process.env, Math.ceil(OTP_EXPIRES_SEC / 60));
// An outage of the email provider is an ops alert (email-sender.ts): players are told the code went out anyway.
const realEmailSender =
  configuredSender === null
    ? null
    : withOutageReport(configuredSender, () => reportOps('email.failed'));
const emailSender: EmailSender | null =
  realEmailSender ??
  (process.env['NODE_ENV'] === 'production' ? null : devEmailSender(console.log, devEmailCodes));
if (devEmailCodes !== null && realEmailSender !== null)
  console.warn(
    'DEV_EMAIL_CODES=1 is ignored: EMAIL_* sends real letters, /dev/last-email-code stays empty',
  );
if (emailSender === null)
  console.warn('email login off: no EMAIL_PROVIDER/EMAIL_FROM and a provider key');
const socialLogins = socialLoginsFromEnv(process.env);
const auth = createAuth({
  secret,
  previousSecret,
  db: db?.db ?? null,
  webOrigin,
  baseURL: env('BETTER_AUTH_URL'),
  limits,
  socialLogins,
  emailSender,
  holdsSeat: (id) => [...MatchRoom.live].some((r) => r.holdsSeat(id)),
});
MatchRoom.auth = auth;
// #100: product analytics need the database and the pid key (a secret); without either nothing is collected.
const pidKey = process.env['ANALYTICS_PID_KEY'] ?? '';
const analytics = db !== null && pidKey.length >= 32 ? new PgAnalytics(db.db, pidKey) : null;
if (analytics === null)
  console.warn('analytics off: no database or ANALYTICS_PID_KEY (32+ characters)');
// #120: web push needs the VAPID pair (secrets) and the database; without them the push routes answer 404.
// Without any VAPID_* variable a pair of its own from the auth secret (derived-keys.ts), with the site as contact.
const vapidEnv = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'].some(
  (k) => env(k) !== null,
);
const vapid = vapidEnv
  ? vapidFromEnv(process.env)
  : hasDatabase && webOrigin?.startsWith('https://') === true
    ? derivedVapid(keysSecret, webOrigin)
    : null;
if (db === null || vapid === null)
  console.warn('web push off: no database or VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY/VAPID_SUBJECT');
const pushTransport = db === null || vapid === null ? null : webPushTransport(vapid);
/**
 * Network audit r2 N1: during a deploy the old slot keeps its matches while the hub's requests reach the new one, so a
 * player who closed the tab is looked up in the other container too (only the VPS proxy relay; Fly has no peers).
 */
function elsewhereMatchOf():
  ((userId: string, authorization: string) => Promise<PeerReturn | null>) | null {
  if (db === null || vpsInstance === null) return null;
  const peers = peersFromEnv(env('INSTANCE_PEERS'));
  if (peers.length === 0) return null;
  const gameDb = db.db;
  const self = vpsInstance;
  const ask = askPeerReturn(port);
  return async (userId, authorization) => {
    let owners: string[];
    try {
      const now = new Date();
      owners = await ownersOfUserMatches(gameDb, userId, self, now);
      // Network audit r3 M1: a waiting room of the other slot is asked about too, after the matches.
      for (const o of await ownersOfWaitingRooms(gameDb, self, now))
        if (!owners.includes(o)) owners.push(o);
    } catch (e) {
      // Without the database the hub answers as before: nothing to come back to here.
      console.error('looking up matches on other slots failed', (e as Error).message);
      return null;
    }
    for (const owner of owners.filter((o) => peers.includes(o))) {
      const found = await ask(owner, authorization);
      if (found !== null) return found;
    }
    return null;
  };
}
/**
 * Network audit r2 N9: an invite request about a room that lives on the other slot of the VPS (a rollout drains the
 * old one) is answered there. Only a peer whose lease on that room is live; never a request a peer already relayed.
 */
function relayInvite(): NonNullable<GameServerOptions['relayInvite']> | null {
  if (db === null || vpsInstance === null) return null;
  const peers = peersFromEnv(env('INSTANCE_PEERS')).filter((p) => p !== vpsInstance);
  if (peers.length === 0) return null;
  const gameDb = db.db;
  const relay = relayHttp(port);
  const self = vpsInstance;
  return async (room, req, res, body) => {
    if (req.headers[FORWARDED_HEADER] !== undefined) return false;
    if ('id' in room && !MATCH_ID.test(room.id)) return false;
    let row: Awaited<ReturnType<typeof routeById>>;
    try {
      row = 'id' in room ? await routeById(gameDb, room.id) : await routeByCode(gameDb, room.code);
    } catch (e) {
      console.error('invite routing lookup failed', (e as Error).message);
      return false;
    }
    const target = relayTargetOf(row, self, peers, Date.now());
    return target !== null && relay(target, req, res, body);
  };
}
/** Network audit r3 M2: a code whose match plays on the other slot of the VPS during a rollout. */
function startedElsewhere(): ((code: string) => Promise<boolean>) | null {
  if (db === null || vpsInstance === null) return null;
  const gameDb = db.db;
  const self = vpsInstance;
  return async (code) => {
    try {
      return await codeStartedElsewhere(gameDb, code, self, new Date());
    } catch (e) {
      console.error('looking up a code on other slots failed', (e as Error).message);
      return false;
    }
  };
}
/** Network audit r3 M3: friend invites into waiting rooms of the other slot of the VPS during a rollout. */
function peerInviteCodes(): NonNullable<GameServerOptions['peerInviteCodes']> | null {
  if (db === null || vpsInstance === null) return null;
  const gameDb = db.db;
  const self = vpsInstance;
  return (userId, now) => peerWaitingCodes(gameDb, userId, self, now);
}
const server = createGameServer({
  auth,
  webOrigin,
  ipPolicy: ipPolicy(process.env),
  limits,
  db: db?.db ?? null,
  emailLogin: emailSender !== null,
  shopEnabled: shopEnabledFromEnv(process.env),
  analytics,
  pushPublicKey: db === null ? null : (vapid?.publicKey ?? null),
  pushTransport,
  // #237 decision 2: the fake provider for development and e2e; billingFakeFromEnv throws in production.
  webBilling: billingFakeFromEnv(process.env) ? new FakeBillingProvider() : null,
  logins: loginsOf(emailSender, socialLogins),
  authBaseURL: env('BETTER_AUTH_URL'),
  devEmailCodes,
  devProgress,
  elsewhereMatchOf: elsewhereMatchOf(),
  startedElsewhere: startedElsewhere(),
  relayInvite: relayInvite(),
  peerInviteCodes: peerInviteCodes(),
});
// #120: the «Реванш разом» push from the results room.
MatchRoom.push = db === null || pushTransport === null ? null : pushSender(db.db, pushTransport);
let stopLeases: (() => void) | undefined;
// Installed before the restore, so a signal during boot still hands over what was claimed.
const stop = (): Promise<void> =>
  shutdown(server, {
    db: db?.db ?? null,
    machineId,
    ...(stopLeases === undefined ? {} : { stopLeases }),
    // Queued Sentry events go before the process does (at most 2 s).
    exit: (code) => {
      void flushSentry().finally(() => process.exit(code));
    },
  });
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    void stop();
  });
}
// #72 decision 4: a draining machine keeps its matches, then takes the SIGTERM path with nothing (or only overdue
// matches) left. Leases stay renewed until then.
const drain = new DeployDrain({
  rooms: () => MatchRoom.live,
  now: () => MatchRoom.now(),
  setDraining: (v) => {
    MatchRoom.deployDraining = v;
  },
  exit: stop,
});
// Network audit r2 N5: a draining peer that retries after a lost answer gets the room already made.
const rematchHere = onceForResultsRoom((p) => MatchRoom.createRematchHere(p));
installOpsRoutes(server, {
  token: env('INTERNAL_TOKEN'),
  storageHealthy: () => MatchRoom.persistence?.health.healthy ?? true,
  draining: () => drain.active || MatchRoom.draining,
  drain: () => {
    if (drain.begin()) drain.startTicking();
  },
  // Network audit r2 N5: the rematch of a match that ended on the draining peer slot is made here.
  rematch: async (body) => {
    const pending = parseRematchBody(body);
    if (pending === null) throw new Error('invalid rematch');
    return rematchHere(pending);
  },
});
// Network audit r2 N5: while this slot drains, a rematch room is made on the peer that takes new rooms.
const internalToken = env('INTERNAL_TOKEN');
if (vpsInstance !== null && internalToken !== null) {
  const peer = peersFromEnv(env('INSTANCE_PEERS')).find((p) => p !== vpsInstance);
  if (peer !== undefined) {
    const send = forwardRematch(port, internalToken);
    MatchRoom.rematchElsewhere = (pending) => send(peer, pending);
  }
}
if (db !== null && instanceId !== null) {
  // Two requests for the same orphaned match must not build two rooms.
  const claiming = new Map<string, Promise<ClaimOutcome>>();
  installRouting(server, {
    self: instanceId,
    draining: () => drain.active || MatchRoom.draining,
    isLocalRoom: (id) => matchMaker.getLocalRoomById(id) !== undefined,
    hasLocalCode: (code) => roomCodes.has(code),
    byId: (id) => routeById(db.db, id),
    byCode: (code) => routeByCode(db.db, code),
    claim: (id) => {
      const pending = claiming.get(id);
      if (pending !== undefined) return pending;
      if (matchMaker.getLocalRoomById(id) !== undefined) return Promise.resolve('restored');
      const p = restoreMatch(db.db, id, machineId).then(
        (r): ClaimOutcome => {
          console.log(`match ${id}: claimed from a machine that is gone (${r})`);
          return r === 'restored' || r === 'taken' ? r : 'gone';
        },
        (): ClaimOutcome => 'gone',
      );
      claiming.set(id, p);
      void p.finally(() => claiming.delete(id));
      return p;
    },
    now: () => Date.now(),
    relay:
      flyMachineId !== null
        ? { kind: 'fly' }
        : {
            kind: 'proxy',
            peers: peersFromEnv(env('INSTANCE_PEERS')),
            forward: forwardMatchmaking(port),
          },
  });
}
if (db !== null) {
  await migrateDb(db.db);
  const store = new PgMatchStore(db.db, machineId, serverBuild);
  const health = new StorageHealth();
  MatchRoom.persistence = { store, health };
  MatchRoom.ledger = new PgLedgerStore(db.db);
  MatchRoom.firstGame = new PgFirstGameStore(db.db);
  const gameDb = db.db;
  MatchRoom.blocks = { blockedAmong: (userId, others) => blockedAmong(gameDb, userId, others) };
  // #99 «Покликати друга»: a friend's join uses its invite up in the DB.
  MatchRoom.invites = { claim: (id, matchId, now) => claimCallFriend(gameDb, id, matchId, now) };
  // #100: game_start, rematch and invite_first_roll from the rooms.
  if (analytics !== null) MatchRoom.analytics = roomAnalytics(gameDb, analytics);
  // #115 decision 7: «Ліга: +N» on the results screen, once the meta job wrote the match's results.
  MatchRoom.leaguePoints = (matchId) => leaguePointsOfMatch(gameDb, matchId);
  // #111 decision 5: seat device hashes for the league's «different devices» (key from the auth secret).
  MatchRoom.deviceKey = deviceKey(keysSecret);
  setInterval(() => {
    store.ping().then(
      () => {
        health.healthy = true;
      },
      (e: unknown) => {
        if (health.healthy) console.error('storage health check failed', (e as Error).message);
        health.healthy = false;
      },
    );
  }, HEALTH_CHECK_MS).unref();
  // Renewal starts before the restore: a long boot must not let the first claimed leases run out.
  stopLeases = startLeaseRenewal(db.db, machineId);
  // ADR 0006 §4: rebuild before taking traffic, so a rejoin never finds «room not found».
  const report = await restoreMatches(db.db, machineId);
  console.log(
    `restored ${report.restored.length} matches in ${report.ms} ms` +
      (report.abandoned.length > 0 ? `, abandoned ${report.abandoned.length}` : '') +
      (report.failed.length > 0 ? `, failed ${report.failed.length}` : ''),
  );
  // #122: journal 30 days, guests 7 days, expired sessions and codes; daily, one process at a time.
  startRetention(db.db);
  // #111: XP and levels after each finished match, off the room's hot path.
  // #100: level_up and game_end come from the meta worker (it knows place, XP and the league gate).
  const hooks = analytics === null ? null : metaEventHooks(analytics);
  startMetaWorker(db.db, hooks?.onLevelUp, hooks?.onSeatEnd);
  // #120 + #115: the weekly league summary push, from Monday 09:00 local.
  if (pushTransport !== null) startWeeklyPush(db.db, pushTransport);
} else {
  console.warn('DATABASE_URL is not set: matches are kept in memory only');
}
await server.listen(port);
console.log(`rollisle server listening on ${port}`);
const metricsPort = env('METRICS_PORT');
if (metricsPort !== null) {
  const exporter = createExporter(() =>
    [...MatchRoom.live].map((r) => ({ phase: r.phase, clients: r.clients.length })),
  );
  // '::' also takes IPv4 where the host has IPv6 (Fly private network); METRICS_HOST=0.0.0.0 on IPv4-only hosts.
  await serveMetrics(exporter, Number(metricsPort), env('METRICS_HOST') ?? '::');
  console.log(`metrics on ${metricsPort}/metrics`);
}
