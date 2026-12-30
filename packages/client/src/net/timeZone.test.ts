// @vitest-environment jsdom
/** Spec §25 З1062: a player who already exists gets the time zone of the device, not Kyiv's for ever. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchTimeZone } from './timeZone.ts';

let zone: string | undefined;
let token: string | null;
let answer: () => Promise<Response>;
const asked: unknown[] = [];
const server = vi.fn<typeof fetch>(async (url, init) => {
  asked.push([init?.method, url, init?.headers, JSON.parse(String(init?.body))]);
  return answer();
});
const said = (as: string, timeZone: string): unknown => [
  'PUT',
  'http://srv/api/profile/time-zone',
  { Authorization: `Bearer ${as}`, 'Content-Type': 'application/json' },
  { timeZone },
];
const settle = (): Promise<void> => new Promise((done) => setTimeout(done));
async function showAgain(): Promise<void> {
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
}
let stop = (): void => {};
async function open(): Promise<void> {
  stop = watchTimeZone('http://srv', { get: async () => token }, server);
  await settle();
}

beforeEach(() => {
  zone = 'America/Toronto';
  token = 't1';
  answer = async () => new Response('{}', { status: 200 });
  asked.length = 0;
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(
    () => ({ timeZone: zone }) as Intl.ResolvedDateTimeFormatOptions,
  );
});
afterEach(() => {
  stop();
  vi.restoreAllMocks();
});

it('tells the zone on opening the game, once', async () => {
  await open();
  await showAgain();
  expect(asked).toEqual([said('t1', 'America/Toronto')]);
});

it('tells it again after a journey and for another player', async () => {
  await open();
  zone = 'Asia/Tokyo';
  await showAgain();
  token = 't2';
  await showAgain();
  expect(asked.slice(1)).toEqual([said('t1', 'Asia/Tokyo'), said('t2', 'Asia/Tokyo')]);
});

it('does not repeat what the server refused, but repeats what did not get through', async () => {
  answer = async () => new Response(null, { status: 429 });
  await open();
  await showAgain();
  expect(asked).toHaveLength(1);
  stop();
  answer = async () => Promise.reject(new TypeError('offline'));
  await open();
  answer = async () => new Response(null, { status: 503 });
  await showAgain();
  await showAgain();
  expect(asked).toHaveLength(4);
});

it('says nothing without a player or a zone', async () => {
  token = null;
  await open();
  token = 't1';
  zone = undefined;
  await showAgain();
  expect(asked).toEqual([]);
});
