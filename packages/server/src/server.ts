/** Game server: one Colyseus process with the match room (ADR 0006). */
import type { PeerReturn, SeatElsewhere } from './deploy/forward.ts';
import { DEV_LEVEL_PATH, handleDevLevel } from './meta/dev-level.ts';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { matchMaker, Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { MAX_FRAME_BYTES } from '@rollisle/protocol';
import { toNodeHandler } from 'better-auth/node';
import { APP_ORIGIN, AUTH_BASE_PATH, type GameAuth } from './auth/auth.ts';
import { guardHttpServer, guardMatchmaking } from './http-guard.ts';
import { MatchRoom, roomCodes } from './match-room.ts';
import type { IpPolicy, RateLimitStore } from './rate-limit.ts';
import {
  handleBotLevel,
  handleLocale,
  handleMe,
  handleMeMinor,
  handleMyMatch,
  handleMySeat,
  ME_MATCH_PATH,
  ME_SEAT_PATH,
  ME_PATH,
  ME_MINOR_PATH,
  PROFILE_BOT_LEVEL_PATH,
  PROFILE_LOCALE_PATH,
} from './profile.ts';
import { handleNick, PROFILE_NICK_PATH } from './auth/nick-edit.ts';
import {
  ACCOUNT_DELETE_CANCEL_PATH,
  ACCOUNT_DELETE_PATH,
  handleAccountDelete,
  handleAccountDeleteCancel,
  handleTimeZone,
  PROFILE_TIME_ZONE_PATH,
} from './accounts/account-http.ts';
import { AGE_CODE_PATH, handleAgeCode } from './accounts/age-code.ts';
import { ACCOUNT_EXPORT_PATH, handleAccountExport } from './accounts/export-http.ts';
import type { OnLinked } from './accounts/linked.ts';
import type { Db } from './db/client.ts';
import {
  BLOCKS_PATH,
  FRIENDS_PATH,
  handleFriends,
  INBOX_PATH,
  REPORTS_PATH,
  SHOW_ONLINE_PATH,
  type FriendsDeps,
} from './friends/http.ts';
import { tagOf } from './friends/friends.ts';
import {
  ACHIEVEMENTS_PATH,
  PROGRESS_PATH,
  LAST_RESULT_PATH,
  HISTORY_PATH,
  STORY_PATH,
  PAST_MATCH_PATH,
  STATS_PATH,
  GOALS_PATH,
  GOALS_REPLACE_PATH,
  LEAGUE_PATH,
  LEAGUE_SEEN_PATH,
  LEAGUE_SUMMARY_PATH,
  APPEARANCE_PATH,
  CONFIG_PATH,
  handleShop,
  FAKE_CHECKOUT_PATH,
  ITEMS_PATH,
  PRICES_PATH,
  PURCHASE_PATH,
  WEBHOOK_PATH,
  PURCHASES_PATH,
  SHOWCASE_OFFER_PATH,
} from './shop/http.ts';
import type { WebBillingProvider } from './shop/billing.ts';
import { catalogueOf, SHOP_ITEMS, type ShopItem } from './shop/catalogue.ts';
import { roomSkins } from './shop/room-skins.ts';
import { peopleOf } from './room-people.ts';
import { handleMatchReplay, MATCH_REPLAY_PATH } from './meta/match-replay.ts';
import { appearanceOf } from './shop/appearance.ts';
import { FakeBillingProvider } from './shop/fake-billing.ts';
import {
  DEV_EMAIL_CODE_PATH,
  handleDevEmailCode,
  type DevEmailCodes,
  type Login,
} from './auth/logins.ts';
import type { PgAnalytics } from './analytics/analytics.ts';
import { COUNTERS_PATH, CONSENT_PATH, EVENTS_PATH, handleAnalytics } from './analytics/http.ts';
import {
  handleInvites,
  INVITES_PATH,
  ROOM_PREVIEW_PATH,
  type InvitesDeps,
} from './invites/http.ts';
import { handlePush, PUSH_PATH } from './push/http.ts';
import { pushSender } from './push/push.ts';
import type { PushTransport } from './push/transport.ts';
import {
  handleLinkEmail,
  handleLinkEmailVerify,
  LINK_EMAIL_PATH,
  LINK_EMAIL_VERIFY_PATH,
} from './accounts/link-email.ts';
import {
  handleSocialClaim,
  handleSocialDone,
  handleSocialGo,
  handleSocialStart,
  SOCIAL_CLAIM_PATH,
  SOCIAL_DONE_PATH,
  SOCIAL_GO_PATH,
  SOCIAL_START_PATH,
  type SocialDeps,
} from './accounts/social.ts';
import {
  handleSocialAppCallback,
  handleSocialAppClaim,
  handleSocialAppStart,
  isAppCallback,
  SOCIAL_APP_CLAIM_PATH,
  SOCIAL_APP_START_PATH,
} from './accounts/social-app.ts';
import {
  handleSessionClaim,
  handleSessionTransfer,
  SESSION_CLAIM_PATH,
  SESSION_TRANSFER_PATH,
} from './auth/session-transfer.ts';

/** Colyseus room name clients use in `create` and `join`. */
export const MATCH_ROOM = 'match';

const SHOP_CATALOGUE = catalogueOf(SHOP_ITEMS);
/** #237 e2e: with the fake provider only, one paid test skin is for sale (no art; the client shows it by id). */
export const FAKE_TEST_ITEM: ShopItem = {
  id: 'skin.test',
  class: 'skin',
  free: false,
  price: { tier: 't1' },
};
const FAKE_SHOP_CATALOGUE = catalogueOf([...SHOP_ITEMS, FAKE_TEST_ITEM]);

export interface GameServerOptions {
  /** Better Auth (#69): its routes are served under /api/auth on the same port; null = no auth routes. */
  readonly auth?: GameAuth | null;
  /** WEB_ORIGIN: when set, browsers may call the HTTP API from this origin and the app's (APP_ORIGIN) only (CORS); null = any origin. */
  readonly webOrigin?: string | null;
  /** #70: where the client IP comes from (default: the socket address). */
  readonly ipPolicy?: IpPolicy;
  /** #70: shared counters of the matchmaking limits; null = no matchmaking limits (unit tests). */
  readonly limits?: RateLimitStore | null;
  /** #109: the database the account deletion runs its registry on; null = Better Auth in memory only. */
  readonly db?: Db | null;
  /** #109: an email sender is configured, so the link-email routes answer (else 404). */
  readonly emailLogin?: boolean;
  /** #119: `SHOP_ENABLED`; off by default, so purchases answer 404 and «Хочу цей скін» records demand. */
  readonly shopEnabled?: boolean;
  /** #100: product events of consenting users (needs `db` and ANALYTICS_PID_KEY); null = events are dropped. */
  readonly analytics?: PgAnalytics | null;
  /** #120: the VAPID public key; null = web push is off (its routes answer 404). */
  readonly pushPublicKey?: string | null;
  /** #120: sends pushes (VAPID); null = no pushes are sent. */
  readonly pushTransport?: PushTransport | null;
  /** #237: the web merchant of record (the fake one with BILLING_FAKE=1 until #129); null = web checkout answers 503. */
  readonly webBilling?: WebBillingProvider | null;
  /** Sign-in methods the client may offer (`/api/config`). */
  readonly logins?: readonly Login[];
  /** #109: BETTER_AUTH_URL, this server's public address for the provider flows; null = from each request. */
  readonly authBaseURL?: string | null;
  /** e2e only (DEV_EMAIL_CODES=1, never production): serves `/dev/last-email-code`. */
  readonly devEmailCodes?: DevEmailCodes | null;
  /** e2e only (DEV_PROGRESS=1, never production): serves `POST /dev/level`. */
  readonly devProgress?: boolean;
  /**
   * Network audit r2 N1: the match in play of another server container (a deploy drains the old slot) that this
   * session can come back to; null = only the rooms of this process count.
   */
  readonly elsewhereMatchOf?:
    ((userId: string, authorization: string) => Promise<string | PeerReturn | null>) | null;
  /**
   * Network audit r3 M2: a code whose match plays on another server container (a deploy drains the old slot), so a
   * code join answers «Партія вже йде», not «Цієї кімнати вже немає».
   */
  readonly startedElsewhere?: ((code: string) => Promise<boolean>) | null;
  /**
   * Backlog C15, D08 (spec §25 З459): the match of a rejoin that found no room here has ended for good (its results
   * room closed), so the answer says so and the client stops asking.
   */
  readonly matchEnded?: ((matchId: string) => Promise<boolean>) | null;
  /** Lobby crash (spec §25 З512): the waiting room of a rejoin that found no room here was lost with a crash. */
  readonly lobbyLost?: ((matchId: string) => Promise<boolean>) | null;
  /** Network audit r2 N9: answers an invite request about a room of the other server container there. */
  readonly relayInvite?: NonNullable<InvitesDeps['relay']> | null;
  /** Network audit r3 M3: codes of invited-to waiting rooms of the other server container (friends inbox). */
  readonly peerInviteCodes?: NonNullable<FriendsDeps['peerCodes']> | null;
  /** Network audit r7 M2 (spec §25 З393): a seat of this session on the other server container. */
  readonly seatElsewhere?: SeatElsewhere | null;
  /**
   * Scenario audit r7 group 3 (spec §25 З407): claims the matches of a user that nobody holds (recovery.ts
   * `claimOrphansOf`); true = look again. Null = only the rooms of this process and the peer count.
   */
  readonly claimOrphansOf?: ((userId: string) => Promise<boolean>) | null;
  /**
   * Backlog D09 (spec §25 З457): the user holds a seat in a live match another machine owns (matches-repo
   * `heldElsewhere`); the hub then asks again a while. Null = never said.
   */
  readonly heldElsewhere?: ((userId: string) => Promise<boolean>) | null;
}

export function createGameServer(options: GameServerOptions = {}): Server {
  const auth = options.auth ?? null;
  const webOrigin = options.webOrigin ?? null;
  if (webOrigin !== null) {
    // Colyseus answers CORS for every HTTP route (preflights included) and echoes any origin by default.
    // The iPhone app's page is not on the site (ADR 0011), so it is the one other origin.
    matchMaker.controller.getCorsHeaders = (headers) => ({
      'Access-Control-Allow-Origin': headers.get('origin') === APP_ORIGIN ? APP_ORIGIN : webOrigin,
      Vary: 'Origin',
    });
  }
  // D83: a frame above 16 KB closes the socket at the WebSocket layer (Colyseus's default is 4 KB). The action
  // handler also rejects a decoded message whose JSON is above 16 KB (msgpack is more compact than JSON).
  // Our own SIGTERM handling saves and hands over every match (#64, recovery.ts), so Colyseus's is off.
  // #70: every request and upgrade carries the trusted client IP; open sockets per IP are capped.
  const http = createServer();
  guardHttpServer(http, options.ipPolicy ?? { header: null });
  // Without a store only the shape checks run (tests, tools); production always has one (main.ts).
  guardMatchmaking(
    options.limits ?? null,
    Date.now,
    async (code) =>
      MatchRoom.startedWithCode(code) || ((await options.startedElsewhere?.(code)) ?? false),
    (code) => roomCodes.wasRecent(code),
    (code) => MatchRoom.startedCallable(code),
    async (matchId) =>
      MatchRoom.endedHere(matchId) || ((await options.matchEnded?.(matchId)) ?? false),
    async (matchId) =>
      !MatchRoom.lobbyClosedHere(matchId) && ((await options.lobbyLost?.(matchId)) ?? false),
    () => MatchRoom.full(),
  );
  MatchRoom.limits = options.limits ?? null;
  // #117, #119: the host's skin is checked against the same catalogue the shop sells from.
  const catalogue =
    options.webBilling instanceof FakeBillingProvider ? FAKE_SHOP_CATALOGUE : SHOP_CATALOGUE;
  MatchRoom.skins = roomSkins(options.db ?? null, catalogue);
  // #112 decision 5: the frame ring and the title the room shows come from «Профіль → Вигляд».
  const wardrobeDb = options.db ?? null;
  MatchRoom.appearance =
    wardrobeDb === null ? null : (userId) => appearanceOf(wardrobeDb, catalogue, userId);
  // Backlog C06 (З452): the tag next to the nick from the first join, not only after the friends list drew it.
  MatchRoom.drawTag = wardrobeDb === null ? null : (userId) => tagOf(wardrobeDb, userId);
  // Scenario audit r1 group 3 L2: a restored match names its seats before their users come back.
  MatchRoom.people =
    wardrobeDb === null
      ? null
      : (ids, matchId) => peopleOf(wardrobeDb, ids, new Date(MatchRoom.now()), matchId);
  const server = new Server({
    transport: new WebSocketTransport({ maxPayload: MAX_FRAME_BYTES, server: http }),
    gracefullyShutdown: false,
    ...(auth === null
      ? {}
      : {
          express: mountAuth(
            auth,
            options.limits ?? null,
            options.db ?? null,
            options.emailLogin ?? false,
            options.shopEnabled ?? false,
            options.analytics ?? null,
            options.pushPublicKey ?? null,
            options.pushTransport ?? null,
            options.webBilling ?? null,
            webOrigin ?? '',
            options.logins ?? [],
            options.devEmailCodes ?? null,
            options.authBaseURL ?? null,
            options.devProgress ?? false,
            options.elsewhereMatchOf ?? null,
            options.relayInvite ?? null,
            options.peerInviteCodes ?? null,
            options.seatElsewhere ?? null,
            options.claimOrphansOf ?? null,
            options.heldElsewhere ?? null,
          ),
        }),
  });
  // `join('match', { code })` finds the waiting room whose metadata holds this code (D86).
  server.define(MATCH_ROOM, MatchRoom).filterBy(['code']);
  return server;
}

/** Routes `/api/auth/*` to Better Auth (spec #69 §3) and the profile API that uses its sessions (#97). A path route, so `/` stays Colyseus's (the healthcheck). */
function mountAuth(
  auth: GameAuth,
  limits: RateLimitStore | null,
  db: Db | null,
  emailLogin: boolean,
  shopEnabled: boolean,
  analytics: PgAnalytics | null,
  pushPublicKey: string | null,
  pushTransport: PushTransport | null,
  webBilling: WebBillingProvider | null,
  webOrigin: string,
  logins: readonly Login[],
  devEmailCodes: DevEmailCodes | null,
  authBaseURL: string | null,
  devProgress: boolean,
  elsewhereMatchOf:
    ((userId: string, authorization: string) => Promise<string | PeerReturn | null>) | null,
  relayInvite: NonNullable<InvitesDeps['relay']> | null,
  peerInviteCodes: NonNullable<FriendsDeps['peerCodes']> | null,
  seatElsewhere: SeatElsewhere | null,
  claimOrphansOf: ((userId: string) => Promise<boolean>) | null,
  heldElsewhere: ((userId: string) => Promise<boolean>) | null,
) {
  const handler = toNodeHandler(auth);
  const path = new RegExp(`^${AUTH_BASE_PATH}(?:/|$)`);
  return (app: {
    all(path: RegExp, fn: (req: IncomingMessage, res: ServerResponse) => void): unknown;
  }): void => {
    app.all(path, (req, res) => {
      // The app shells' sign-in comes back to the same address as the browser's (social-app.ts).
      if (isAppCallback(req.url)) return void handleSocialAppCallback(social, req, res);
      handler(req, res).catch((e: unknown) => {
        console.error('auth request failed', (e as Error).message);
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
    });
    // #97: the bot level of the player's solo matches (Settings), same bearer session.
    app.all(new RegExp(`^${PROFILE_BOT_LEVEL_PATH}$`), (req, res) => {
      void handleBotLevel(auth, req, res);
    });
    // #118: the account's app language for server texts.
    app.all(new RegExp(`^${PROFILE_LOCALE_PATH}$`), (req, res) => {
      void handleLocale(auth, req, res);
    });
    // #121: the 13–17 policy flags (D191) for the client; no age or date.
    app.all(new RegExp(`^${ME_PATH}$`), (req, res) => {
      void handleMe(auth, req, res, db);
    });
    // З370: a 13–17 answer of the age step for a player who came back by cookie; only ever makes them younger.
    app.all(new RegExp(`^${ME_MINOR_PATH}$`), (req, res) => {
      void handleMeMinor(auth, req, res, db, (id) => MatchRoom.watchChanged(id));
    });
    // Network audit r1 H3: «Повернутися в партію» on the hub of a new tab, browser or device.
    app.all(new RegExp(`^${ME_MATCH_PATH}$`), (req, res) => {
      void handleMyMatch(
        auth,
        (id, suspended) => MatchRoom.returnMatchOf(id, suspended),
        req,
        res,
        elsewhereMatchOf,
        (id) => MatchRoom.isWaitingRoom(id),
        claimOrphansOf,
        (id) => MatchRoom.startedCodeOf(id),
        heldElsewhere,
      );
    });
    // Network audit r7 M2: the other slot asks whether this session holds a seat here.
    app.all(new RegExp(`^${ME_SEAT_PATH}$`), (req, res) => {
      void handleMySeat(auth, (id) => [...MatchRoom.live].some((r) => r.holdsSeat(id)), req, res);
    });
    // #94: onboarding nick and moving a session out of an in-app browser.
    app.all(new RegExp(`^${PROFILE_NICK_PATH}$`), (req, res) => {
      void handleNick(auth, limits, req, res);
    });
    app.all(new RegExp(`^${SESSION_TRANSFER_PATH}$`), (req, res) => {
      void handleSessionTransfer(auth, limits, req, res);
    });
    app.all(new RegExp(`^${SESSION_CLAIM_PATH}$`), (req, res) => {
      void handleSessionClaim(auth, limits, req, res);
    });
    // #109: delete the account (a guest at once, an account after 7 days), cancel, and the weekly-meta time zone.
    app.all(new RegExp(`^${ACCOUNT_DELETE_PATH}$`), (req, res) => {
      void handleAccountDelete(
        auth,
        db,
        (id) => [...MatchRoom.live].some((r) => r.holdsSeat(id)),
        req,
        res,
        undefined,
        seatElsewhere,
      );
    });
    app.all(new RegExp(`^${ACCOUNT_DELETE_CANCEL_PATH}$`), (req, res) => {
      void handleAccountDeleteCancel(auth, req, res);
    });
    app.all(new RegExp(`^${PROFILE_TIME_ZONE_PATH}$`), (req, res) => {
      void handleTimeZone(auth, req, res);
    });
    // #110: friends, blocks, reports, «show online»; they need the database.
    if (db !== null) {
      // Safety audit r2 H1 (D338): the player's own copy of their data, for every way in.
      app.all(new RegExp(`^${ACCOUNT_EXPORT_PATH}$`), (req, res) => {
        void handleAccountExport(auth, db, limits, req, res);
      });
      // D1080: «Вказано не той вік», a one-use code for the letter to support.
      app.all(new RegExp(`^${AGE_CODE_PATH}$`), (req, res) => {
        void handleAgeCode(auth, db, limits, req, res);
      });
      // З790: a past match by turns, for those who sat in it.
      app.all(MATCH_REPLAY_PATH, (req, res) => {
        void handleMatchReplay(auth, db, limits, req, res);
      });
      // #120: a push goes in the background; the policy may drop it, a failure is only logged.
      const push = pushTransport === null ? undefined : pushSender(db, pushTransport);
      const friends = (req: IncomingMessage, res: ServerResponse): void => {
        void handleFriends(
          {
            auth,
            db,
            limits,
            connected: (id) => [...MatchRoom.live].some((r) => r.holdsSeat(id)),
            rooms: { byId: (id) => [...MatchRoom.live].find((r) => r.roomId === id) ?? null },
            watched: (viewer, ids) => MatchRoom.watchedMatches(viewer, ids),
            changed: (id) => MatchRoom.watchChanged(id),
            ...(analytics === null ? {} : { analytics }),
            ...(push === undefined ? {} : { push }),
            ...(relayInvite === null ? {} : { relay: relayInvite }),
            ...(peerInviteCodes === null ? {} : { peerCodes: peerInviteCodes }),
          },
          req,
          res,
        );
      };
      app.all(FRIENDS_PATH, friends);
      app.all(INBOX_PATH, friends);
      app.all(new RegExp(`^(?:${BLOCKS_PATH}|${REPORTS_PATH}|${SHOW_ONLINE_PATH})$`), friends);
      // #100: product events with consent, the consent itself and the anonymous counters.
      const events = (req: IncomingMessage, res: ServerResponse): void => {
        void handleAnalytics({ auth, db, limits, analytics }, req, res);
      };
      app.all(new RegExp(`^(?:${EVENTS_PATH}|${CONSENT_PATH})$`), events);
      app.all(COUNTERS_PATH, events);
      // #99: invites into waiting rooms, their previews and the invitee's age-gate refusal.
      const live = (): MatchRoom[] => [...MatchRoom.live];
      const invites = (req: IncomingMessage, res: ServerResponse): void => {
        void handleInvites(
          {
            auth,
            db,
            limits,
            rooms: {
              byId: (id) => live().find((r) => r.roomId === id) ?? null,
              byCode: (code) => live().find((r) => r.waitingRoom?.code === code) ?? null,
              rematchGuestRoom: (matchId, userId) => MatchRoom.rematchGuestRoom(matchId, userId),
            },
            ...(analytics === null ? {} : { analytics }),
            ...(relayInvite === null ? {} : { relay: relayInvite }),
          },
          req,
          res,
        );
      };
      app.all(INVITES_PATH, invites);
      // #120: web push subscriptions and the switches of Settings → Сповіщення.
      app.all(PUSH_PATH, (req, res) => {
        void handlePush({ auth, db, limits, publicKey: pushPublicKey }, req, res);
      });
      app.all(ROOM_PREVIEW_PATH, invites);
    }
    // #119: config flag, entitlements, «Хочу цей скін», skin trials, showcase offer, purchases. #237: web checkout,
    // prices, the provider's webhook and the fake provider's page.
    const shop = (req: IncomingMessage, res: ServerResponse): void => {
      void handleShop(
        {
          auth,
          db,
          catalogue:
            webBilling instanceof FakeBillingProvider ? FAKE_SHOP_CATALOGUE : SHOP_CATALOGUE,
          shopEnabled,
          logins,
          providers: [],
          web: webBilling,
          webOrigin,
          ...(analytics === null ? {} : { analytics }),
        },
        req,
        res,
      );
    };
    app.all(
      new RegExp(
        `^(?:${CONFIG_PATH}|${SHOWCASE_OFFER_PATH}|${PURCHASES_PATH}|${APPEARANCE_PATH}|${ACHIEVEMENTS_PATH}|${PROGRESS_PATH}|${LAST_RESULT_PATH}|${HISTORY_PATH}|${STATS_PATH}|${GOALS_PATH}|${GOALS_REPLACE_PATH}|${LEAGUE_PATH}|${LEAGUE_SUMMARY_PATH}|${LEAGUE_SEEN_PATH})$`,
      ),
      shop,
    );
    app.all(ITEMS_PATH, shop);
    app.all(STORY_PATH, shop);
    app.all(PAST_MATCH_PATH, shop);
    // e2e (#237): the last email code of an address, so a test signs in with an account. Twice guarded: the store
    // exists only with DEV_EMAIL_CODES=1 outside production, and every request checks NODE_ENV again.
    app.all(new RegExp(`^${DEV_EMAIL_CODE_PATH}$`), (req, res) => {
      handleDevEmailCode(devEmailCodes, process.env['NODE_ENV'], req, res);
    });
    // e2e (#112): put the signed-in user at a level with its rewards. Guarded the same way (DEV_PROGRESS=1).
    app.all(new RegExp(`^${DEV_LEVEL_PATH}$`), (req, res) => {
      void handleDevLevel(
        { enabled: devProgress, nodeEnv: process.env['NODE_ENV'], auth, db },
        req,
        res,
      );
    });
    app.all(PURCHASE_PATH, shop);
    app.all(new RegExp(`^${PRICES_PATH}$`), shop);
    app.all(WEBHOOK_PATH, shop);
    app.all(FAKE_CHECKOUT_PATH, shop);
    // #109 part 2: link an email address to the guest (or find that it has an account: the merge path).
    app.all(new RegExp(`^${LINK_EMAIL_PATH}$`), (req, res) => {
      void handleLinkEmail(auth, limits, emailLogin, req, res);
    });
    // #109 decision 8: only for players who agreed (PgAnalytics.track reads the consent).
    const onLinked: OnLinked = (userId, props) => {
      void analytics?.track(userId, 'account_linked', props);
    };
    app.all(new RegExp(`^${LINK_EMAIL_VERIFY_PATH}$`), (req, res) => {
      void handleLinkEmailVerify(auth, emailLogin, req, res, onLinked);
    });
    // #109: Google, Apple and Discord in the browser (start → go → provider → done → claim).
    const social: SocialDeps = {
      auth,
      db,
      webOrigin: webOrigin === '' ? null : webOrigin,
      baseURL: authBaseURL,
      providers: logins.filter((l) => l !== 'email'),
      holdsSeat: (id) => [...MatchRoom.live].some((r) => r.holdsSeat(id)),
      seatElsewhere,
      limits,
      onLinked,
    };
    app.all(new RegExp(`^${SOCIAL_START_PATH}$`), (req, res) => {
      void handleSocialStart(social, req, res);
    });
    app.all(new RegExp(`^${SOCIAL_GO_PATH}$`), (req, res) => {
      void handleSocialGo(social, req, res);
    });
    app.all(new RegExp(`^${SOCIAL_DONE_PATH}(?:\\?|$)`), (req, res) => {
      void handleSocialDone(social, req, res);
    });
    app.all(new RegExp(`^${SOCIAL_CLAIM_PATH}$`), (req, res) => {
      void handleSocialClaim(social, req, res);
    });
    app.all(new RegExp(`^${SOCIAL_APP_START_PATH}$`), (req, res) => {
      void handleSocialAppStart(social, req, res);
    });
    app.all(new RegExp(`^${SOCIAL_APP_CLAIM_PATH}$`), (req, res) => {
      void handleSocialAppClaim(social, req, res);
    });
  };
}
