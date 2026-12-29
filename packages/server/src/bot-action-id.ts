/**
 * Spec §25 З970: the journal says who moved a seat, not whether the person or the bot in their place did. The room
 * gives its bots' moves ids of UUID version 8 (RFC 9562: free for one's own use); a client's are version 4.
 */
import { randomUUID } from 'node:crypto';

const VERSION_AT = 14;

export const botActionId = (): string => {
  const id = randomUUID();
  return `${id.slice(0, VERSION_AT)}8${id.slice(VERSION_AT + 1)}`;
};

export const isBotActionId = (id: string): boolean => id[VERSION_AT] === '8';
