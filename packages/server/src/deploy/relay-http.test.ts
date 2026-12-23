/** Network audit r2 N9: the relay of an API request to the peer slot. */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { relayHttp } from './forward.ts';
import { FORWARDED_HEADER } from './routing.ts';

let server: Server;
let base = '';
let handle: (req: IncomingMessage, res: ServerResponse) => Promise<void> = async () => {};

beforeAll(async () => {
  server = createServer((req, res) => void handle(req, res));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
});

describe('relayHttp', () => {
  it('makes the request again on the peer, marked, and gives its answer back', async () => {
    const seen: RequestInit[] = [];
    const urls: string[] = [];
    const peer: typeof fetch = async (url, init) => {
      urls.push(String(url));
      seen.push(init ?? {});
      return new Response(JSON.stringify({ id: 'x' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    };
    const relay = relayHttp(2567, peer);
    handle = async (req, res) => {
      expect(await relay('server-b', req, res, '{"a":1}')).toBe(true);
    };
    const res = await fetch(`${base}/api/invites?x=1`, {
      method: 'POST',
      headers: { authorization: 'Bearer t', cookie: 'c=1', 'x-other': 'no' },
      body: '{"a":1}',
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'x' });
    expect(urls).toEqual(['http://server-b:2567/api/invites?x=1']);
    const headers = new Headers(seen[0]?.headers);
    expect(headers.get(FORWARDED_HEADER)).toBe('1');
    expect(headers.get('authorization')).toBe('Bearer t');
    expect(headers.get('x-other')).toBeNull();
    expect(seen[0]?.body).toBe('{"a":1}');
  });

  it('never relays a relayed request, a bad instance name or a peer that gives no answer', async () => {
    let calls = 0;
    const down: typeof fetch = () => {
      calls += 1;
      return Promise.reject(new Error('down'));
    };
    const relay = relayHttp(2567, down);
    const answers: boolean[] = [];
    handle = async (req, res) => {
      answers.push(await relay(req.url === '/bad' ? 'Bad Host' : 'server-b', req, res, null));
      if (!res.headersSent) res.writeHead(404).end();
    };
    await fetch(`${base}/again`, { headers: { [FORWARDED_HEADER]: '1' } });
    await fetch(`${base}/bad`);
    await fetch(`${base}/down`);
    expect(answers).toEqual([false, false, false]);
    expect(calls).toBe(1);
  });
});
