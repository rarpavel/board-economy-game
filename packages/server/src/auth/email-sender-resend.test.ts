import { describe, expect, it } from 'vitest';
import { RESEND_URL, emailSenderFromEnv, resendEmailSender } from './email-sender.ts';

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

function recorder(status = 200, body = '{"id":"e1"}') {
  const calls: Call[] = [];
  const fetchFn = (url: string, init: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    return Promise.resolve(new Response(body, { status }));
  };
  return { calls, fetchFn };
}

describe('resend sender', () => {
  it('posts one plain-text letter with the API key as bearer', async () => {
    const { calls, fetchFn } = recorder();
    const send = resendEmailSender({
      key: 're_key',
      from: 'Rollisle <code@x.test>',
      minutes: 10,
      fetchFn,
    });
    await send('a@b.test', '654321', 'sign-in');
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe(RESEND_URL);
    expect(call?.init.method).toBe('POST');
    expect((call?.init.headers as Record<string, string>)['Authorization']).toBe('Bearer re_key');
    const body = JSON.parse(String(call?.init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      from: 'Rollisle <code@x.test>',
      to: 'a@b.test',
      subject: 'Rollisle: 654321',
      tags: [{ name: 'kind', value: 'code-sign-in' }],
    });
    expect(body['text']).toContain('654321');
    expect(body).not.toHaveProperty('html');
    expect(call?.init.signal).toBeInstanceOf(AbortSignal);
  });

  it('throws on a refused letter with only the error name, never the address', async () => {
    const { fetchFn } = recorder(
      422,
      '{"statusCode":422,"name":"validation_error","message":"Invalid `to` field: a@b.test"}',
    );
    const send = resendEmailSender({ key: 'k', from: 'f@x.test', minutes: 10, fetchFn });
    await expect(send('a@b.test', '111111', 'sign-in')).rejects.toThrow(
      /^resend answered 422, validation_error$/,
    );
  });

  it('an unexpected error body is reported as unknown', async () => {
    const { fetchFn } = recorder(500, '{"name":"a@b.test"}');
    const send = resendEmailSender({ key: 'k', from: 'f@x.test', minutes: 10, fetchFn });
    await expect(send('a@b.test', '111111', 'sign-in')).rejects.toThrow(
      /^resend answered 500, unknown$/,
    );
  });
});

describe('emailSenderFromEnv with resend', () => {
  it('resend with key and from = a sender that uses them', async () => {
    const { calls, fetchFn } = recorder();
    const send = emailSenderFromEnv(
      { EMAIL_PROVIDER: 'resend', EMAIL_RESEND_KEY: 'k', EMAIL_FROM: 'f@x.test' },
      10,
      fetchFn,
    );
    await send?.('a@b.test', '222222', 'sign-in');
    expect(calls[0]?.url).toBe(RESEND_URL);
  });

  it('a partial resend configuration fails the boot', () => {
    expect(() =>
      emailSenderFromEnv({ EMAIL_PROVIDER: 'resend', EMAIL_FROM: 'f@x.test' }, 10),
    ).toThrow(/EMAIL_RESEND_KEY/);
    expect(() => emailSenderFromEnv({ EMAIL_RESEND_KEY: 'k', EMAIL_FROM: 'f@x.test' }, 10)).toThrow(
      /EMAIL_PROVIDER/,
    );
  });
});
