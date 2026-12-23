import { describe, expect, it } from 'vitest';
import { withOutageReport } from './email-sender.ts';

const failing = (message: string) => async (): Promise<void> => {
  throw new Error(message);
};

describe('withOutageReport', () => {
  it('reports provider outages and unreachable providers, not refused addresses', async () => {
    const cases: [string, boolean][] = [
      ['resend answered 500, application_error', true],
      ['resend answered 429, rate_limit_exceeded', true],
      ['postmark answered 401, ErrorCode 10', true],
      ['The operation was aborted due to timeout', true],
      ['resend answered 422, validation_error', false],
      ['postmark answered 400, ErrorCode 300', false],
    ];
    for (const [message, alerts] of cases) {
      let reports = 0;
      const sender = withOutageReport(failing(message), () => reports++);
      await expect(sender('a@example.com', '123456', 'sign-in')).rejects.toThrow(message);
      expect(reports, message).toBe(alerts ? 1 : 0);
    }
  });

  it('a letter that goes out reports nothing', async () => {
    let reports = 0;
    const sender = withOutageReport(
      async () => undefined,
      () => reports++,
    );
    await sender('a@example.com', '123456', 'sign-in');
    expect(reports).toBe(0);
  });
});
