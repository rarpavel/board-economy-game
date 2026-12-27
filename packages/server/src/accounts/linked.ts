/**
 * `account_linked` (#109 decision 8, texts-v1 §10): a login was linked to the player, or a guest was merged into the
 * account of that login. Only the method leaves this module, never the address or the provider's id.
 */
import { EVENT_PROPS, type EventProps } from '@rollisle/protocol';

export type OnLinked = (userId: string, props: EventProps<'account_linked'>) => void;

export const LinkMethod = EVENT_PROPS.account_linked.shape.method;

/** The login behind a Better Auth sign-in that merges a guest: the provider of the callback, or the email code. */
export function mergeMethodOf(
  path: string | undefined,
  params: unknown,
  body?: unknown,
): EventProps<'account_linked'>['method'] | null {
  if (path === '/sign-in/email-otp') return 'email';
  const id = (params as { id?: unknown } | undefined)?.id;
  const provider = (body as { provider?: unknown } | undefined)?.provider;
  const method = LinkMethod.safeParse(path === '/sign-in/social' ? provider : id);
  return method.success ? method.data : null;
}
