import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  EMAIL_CODE_TEXTS,
  POSTMARK_URL,
  emailCodeLetter,
  emailSenderFromEnv,
  postmarkEmailSender,
} from './email-sender.ts';

const DOC = fileURLToPath(new URL('../../../../docs/product/texts-v1.md', import.meta.url));

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

function recorder(status = 200, body = '{"ErrorCode":0}') {
  const calls: Call[] = [];
  const fetchFn = (url: string, init: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    return Promise.resolve(new Response(body, { status }));
  };
  return { calls, fetchFn };
}

describe('email code letter', () => {
  it('is the texts-v1 §4.60 copy, Ukrainian first, with the code and minutes filled in', () => {
    const letter = emailCodeLetter('123456', 10);
    expect(letter.subject).toBe('Rollisle: 123456');
    expect(letter.text.indexOf('Твій код')).toBe(0);
    expect(letter.text).toContain('Your Rollisle sign-in code: 123456. It works for 10 min.');
    expect(letter.text).not.toContain('{');
  });

  it('copy matches texts-v1 (a change lands there first)', () => {
    const doc = readFileSync(DOC, 'utf8');
    const row = doc.split('\n').find((l) => l.startsWith('| `email.code.body` |'));
    expect(row).toBe(`| \`email.code.body\` | ${EMAIL_CODE_TEXTS.uk} | ${EMAIL_CODE_TEXTS.en} |`);
    expect(doc).toContain(`| \`email.code.subject\` | ${EMAIL_CODE_TEXTS.subject} |`);
  });
});

describe('postmark sender', () => {
  it('posts one plain-text letter with the server token, no tracking', async () => {
    const { calls, fetchFn } = recorder();
    const send = postmarkEmailSender({
      token: 'tok',
      from: 'Rollisle <code@x.test>',
      minutes: 10,
      fetchFn,
    });
    await send('a@b.test', '654321', 'sign-in');
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe(POSTMARK_URL);
    expect(call?.init.method).toBe('POST');
    expect((call?.init.headers as Record<string, string>)['X-Postmark-Server-Token']).toBe('tok');
    const body = JSON.parse(String(call?.init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      From: 'Rollisle <code@x.test>',
      To: 'a@b.test',
      Subject: 'Rollisle: 654321',
      MessageStream: 'outbound',
      Tag: 'code-sign-in',
      TrackOpens: false,
      TrackLinks: 'None',
    });
    expect(body['TextBody']).toContain('654321');
    expect(body).not.toHaveProperty('HtmlBody');
    expect(call?.init.signal).toBeInstanceOf(AbortSignal);
  });

  it('throws on a refused letter so the code route fails instead of pretending it was sent', async () => {
    const { fetchFn } = recorder(422, '{"ErrorCode":300,"Message":"Invalid To address: a@b.test"}');
    const send = postmarkEmailSender({ token: 'tok', from: 'f@x.test', minutes: 10, fetchFn });
    await expect(send('a@b.test', '111111', 'email-verification')).rejects.toThrow(
      /^postmark answered 422, ErrorCode 300$/,
    );
  });

  it('throws on a network error', async () => {
    const fetchFn = (): Promise<Response> => Promise.reject(new Error('ECONNRESET'));
    const send = postmarkEmailSender({ token: 'tok', from: 'f@x.test', minutes: 10, fetchFn });
    await expect(send('a@b.test', '111111', 'sign-in')).rejects.toThrow('ECONNRESET');
  });
});

describe('emailSenderFromEnv', () => {
  it('no EMAIL_* = no sender', () => {
    expect(emailSenderFromEnv({}, 10)).toBeNull();
    expect(emailSenderFromEnv({ EMAIL_FROM: ' ' }, 10)).toBeNull();
  });

  it('postmark with token and from = a sender that uses them', async () => {
    const { calls, fetchFn } = recorder();
    const send = emailSenderFromEnv(
      { EMAIL_PROVIDER: 'postmark', EMAIL_POSTMARK_TOKEN: 't', EMAIL_FROM: 'f@x.test' },
      10,
      fetchFn,
    );
    expect(send).not.toBeNull();
    await send?.('a@b.test', '222222', 'change-email');
    expect(calls).toHaveLength(1);
  });

  it('a partial or unknown configuration fails the boot', () => {
    expect(() =>
      emailSenderFromEnv({ EMAIL_PROVIDER: 'postmark', EMAIL_FROM: 'f@x.test' }, 10),
    ).toThrow(/EMAIL_POSTMARK_TOKEN/);
    expect(() =>
      emailSenderFromEnv({ EMAIL_POSTMARK_TOKEN: 't', EMAIL_FROM: 'f@x.test' }, 10),
    ).toThrow(/EMAIL_PROVIDER/);
    expect(() =>
      emailSenderFromEnv(
        { EMAIL_PROVIDER: 'smtp', EMAIL_POSTMARK_TOKEN: 't', EMAIL_FROM: 'f' },
        10,
      ),
    ).toThrow(/postmark/);
  });
});
