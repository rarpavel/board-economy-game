/**
 * Which sender email login codes use (#109, #209), kept out of main.ts so its wiring has a test (tech-lead re-audit
 * r2 M4). EMAIL_* (Postmark or Resend) wherever it is set, and an outage of that provider is the `email.failed` ops
 * alert: players are told the code went out anyway. Without EMAIL_* only local play and e2e get a sender that writes
 * the code to the log; production has no email login.
 */
import { emailSenderFromEnv, withOutageReport } from './email-sender.ts';
import { devEmailSender, type DevEmailCodes, type EmailSender } from './logins.ts';

type Env = Readonly<Record<string, string | undefined>>;

export interface LoginEmail {
  /** Null: email login is off. */
  readonly sender: EmailSender | null;
  /** True when the sender sends real letters (EMAIL_* is set). */
  readonly real: boolean;
}

export function loginEmailFromEnv(
  env: Env,
  opts: {
    readonly minutes: number;
    /** Sends the `email.failed` ops alert. */
    readonly reportOutage: () => void;
    readonly devCodes: DevEmailCodes | null;
    readonly log?: (line: string) => void;
  },
): LoginEmail {
  const configured = emailSenderFromEnv(env, opts.minutes);
  if (configured !== null)
    return { sender: withOutageReport(configured, opts.reportOutage), real: true };
  if (env['NODE_ENV'] === 'production') return { sender: null, real: false };
  return { sender: devEmailSender(opts.log ?? console.log, opts.devCodes), real: false };
}
