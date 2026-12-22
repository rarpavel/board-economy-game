/** #100: every texts-v1 §10 event has a strict schema; one valid and one invalid fixture each; batches are strict. */
import { describe, expect, it } from 'vitest';
import {
  ClientEvent,
  CounterBody,
  EVENT_NAMES,
  EVENT_PROPS,
  EventBatch,
  MAX_EVENTS_PER_BATCH,
  SERVER_EVENTS,
  type EventName,
} from './analytics.ts';

const M = '7f1c9a52-3d4e-4b6a-8c2d-1e2f3a4b5c6d';
const hint = { concept: 'L04', has_button: true, mode: 'room', target: 'bot', draft: 'cash' };
const sku = { sku: 'skin.ua', store: 'web', price_tier: 't1' };
const UUID = '7f1c9a52-3d4e-4b6a-8c2d-1e2f3a4b5c6d';

/** [valid props, invalid props] per event. */
const FIXTURES: Record<EventName, [unknown, unknown]> = {
  app_open: [
    { is_new: true, days_since_last: null, entry: 'invite' },
    { is_new: true, days_since_last: null, entry: 'email' },
  ],
  onboarding_step: [
    { step: 'fork', action: 'done', fork_answer: 'yes' },
    { step: 'age', action: 'done', age: 15 },
  ],
  game_start: [
    {
      match_id: M,
      mode: 'room',
      humans: 2,
      bots: 2,
      newbies: 1,
      limit_min: 40,
      tempo: 'normal',
      skin_id: 'skin.ua',
      is_host: true,
      via_invite: false,
      is_first_match: false,
      is_newbie: false,
    },
    { match_id: M, mode: 'room' },
  ],
  game_end: [
    {
      match_id: M,
      place: 1,
      players: 4,
      reason: 'clock',
      emergency_time: false,
      real_min: 52,
      clock_min: 40,
      rounds: 12,
      xp: 120,
      league_counted: true,
      own_moves_share: 9_500,
      is_first_match: false,
      is_newbie: false,
    },
    { match_id: M, place: 1.5 },
  ],
  game_leave: [
    { match_id: M, kind: 'surrender', round: 3 },
    { match_id: M, kind: 'quit', round: 3 },
  ],
  hint_shown: [hint, { ...hint, concept: 'L17' }],
  hint_action: [hint, { ...hint, text: 'x' }],
  trade_result: [
    { match_id: M, source: 'hint_L04', counterparty: 'bot', result: 'accepted' },
    { match_id: M, source: 'hint_L04', counterparty: 'bot', result: 'maybe' },
  ],
  rules_card_view: [
    { card: 'situation_2', action: 'view' },
    { card: 'situation_4', action: 'view' },
  ],
  glossary_open: [
    { source: 'longpress', term: 20 },
    { source: 'longpress', term: 21 },
  ],
  rematch: [
    { match_id: M, ready: 2, of: 3, started: false },
    { match_id: M, ready: -1, of: 3, started: false },
  ],
  invite_created: [
    { kind: 'call_friend', invite_id: 'Ab3dE6gH9k' },
    { kind: 'call_friend', invite_id: 'has space' },
  ],
  invite_opened: [
    { invite_id: 'Ab3dE6gH9k', in_app_browser: true, new_user: true },
    { invite_id: 'Ab3dE6gH9k', in_app_browser: true },
  ],
  invite_first_roll: [
    { invite_id: 'Ab3dE6gH9k', inviter_pid: 'a'.repeat(64) },
    { invite_id: 'Ab3dE6gH9k', inviter_pid: 'user-123' },
  ],
  friend_request: [{ source: 'code' }, { source: 'email' }],
  friend_added: [{ source: 'link' }, {}],
  block: [{ target: 'nick' }, { target: 'nick', nick: 'Оля' }],
  report: [{ target: 'invite' }, { target: 'chat' }],
  account_linked: [
    { method: 'google', merged_guest: true },
    { method: 'google', merged_guest: true, email: 'a@b.c' },
  ],
  push_permission: [{ result: 'granted' }, { result: 'yes' }],
  level_up: [{ level: 5 }, { level: '5' }],
  achievement: [{ ach_id: 'ach.first_win' }, { ach_id: 'Оля' }],
  weekly_goal_done: [{ goal_id: 'goal.trade_3' }, { goal_id: 'olya' }],
  cosmetic_equip: [
    { slot: 'frame', item_id: 'frame.gold' },
    { slot: 'hat', item_id: 'frame.gold' },
  ],
  showcase_view: [{ skin_id: 'skin.ua' }, { skin_id: 'skin ua' }],
  showcase_try: [{ skin_id: 'skin.ua' }, { skin_id: 'olya' }],
  showcase_want: [{ skin_id: 'skin.ua' }, { skin_id: 1 }],
  store_view: [sku, { ...sku, price: 99 }],
  purchase: [sku, { ...sku, store: 'paypal' }],
  refund: [sku, { ...sku, store: '' }],
  discord_activity_start: [{ guild_size_bucket: '6-20' }, { guild_size_bucket: '7' }],
  board_power: [
    { step: 1, median_ms: 33, p95_ms: 41, capped: false },
    { step: 3, median_ms: 33, p95_ms: 41, capped: false },
  ],
  ui_tap: [
    { screen: 'play', target: 'hub-play', n: 3 },
    { screen: 'play', target: 'Olya', n: 3 },
  ],
  cell_tap: [
    { cell: 12, own_turn: true, n: 1 },
    { cell: 12, own_turn: true, n: 0 },
  ],
  screen_view: [{ screen: 'skins' }, { screen: 'shop' }],
};

const envelope = (name: string, props: unknown) => ({
  name,
  ts: 1_797_551_386_000,
  session_id: 's_0123456789',
  platform: 'web',
  app_version: '0.3.1',
  locale: 'uk',
  props,
});

describe('analytics events (#100)', () => {
  it('every event has a valid and an invalid fixture', () => {
    expect(Object.keys(FIXTURES).sort()).toEqual([...EVENT_NAMES].sort());
    for (const name of EVENT_NAMES) {
      const [ok, bad] = FIXTURES[name];
      expect(EVENT_PROPS[name].safeParse(ok).success, `${name} valid`).toBe(true);
      expect(EVENT_PROPS[name].safeParse(bad).success, `${name} invalid`).toBe(false);
    }
  });

  it('a client batch takes client events only, strict envelopes, at most 50', () => {
    const client = EVENT_NAMES.filter((n) => !SERVER_EVENTS.has(n));
    for (const n of client)
      expect(ClientEvent.safeParse(envelope(n, FIXTURES[n][0])).success, n).toBe(true);
    for (const n of SERVER_EVENTS)
      expect(ClientEvent.safeParse(envelope(n, FIXTURES[n][0])).success, n).toBe(false);
    const ok = envelope('app_open', FIXTURES.app_open[0]);
    expect(EventBatch.safeParse({ events: [ok] }).success).toBe(true);
    // An extra key anywhere refuses the whole batch.
    expect(EventBatch.safeParse({ events: [ok, { ...ok, user_id: 'u' }] }).success).toBe(false);
    expect(EventBatch.safeParse({ events: [ok, { ...ok, ip: '1.2.3.4' }] }).success).toBe(false);
    expect(EventBatch.safeParse({ events: [ok], extra: 1 }).success).toBe(false);
    expect(EventBatch.safeParse({ events: [] }).success).toBe(false);
    expect(EventBatch.safeParse({ events: Array(MAX_EVENTS_PER_BATCH + 1).fill(ok) }).success).toBe(
      false,
    );
    expect(EventBatch.safeParse({ events: [{ ...ok, name: 'unknown' }] }).success).toBe(false);
    expect(EventBatch.safeParse({ events: [{ ...ok, locale: 'Ukrainian' }] }).success).toBe(false);
  });

  it('no client field takes a user id, a nick or an email', () => {
    for (const v of [UUID, 'Olya', 'olya@example.com', 'olya_2009']) {
      expect(
        EVENT_PROPS.invite_opened.safeParse({
          invite_id: v,
          in_app_browser: false,
          new_user: false,
        }).success,
        v,
      ).toBe(false);
      expect(EVENT_PROPS.showcase_view.safeParse({ skin_id: v }).success, v).toBe(false);
      expect(EVENT_PROPS.store_view.safeParse({ ...sku, sku: v }).success, v).toBe(false);
      expect(
        EVENT_PROPS.onboarding_step.safeParse({ step: 'fork', action: 'done', fork_answer: v })
          .success,
        v,
      ).toBe(false);
    }
  });

  it('counters carry the platform only', () => {
    expect(CounterBody.safeParse({ platform: 'ios' }).success).toBe(true);
    expect(CounterBody.safeParse({ platform: 'ios', session_id: 's' }).success).toBe(false);
  });
});
