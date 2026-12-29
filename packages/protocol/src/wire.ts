/**
 * The room messages as JSON Schema, one entry per message, for the wire snapshot in test/wire (tech-lead audit r3 M3).
 * Not exported from the package: only the snapshot test reads it.
 */
import { z } from 'zod';
import { ActionEnvelope, JoinOptions, RematchCommand, SeatCommand } from './client.ts';
import { ReactCommand } from './reactions.ts';
import {
  CreateChallengeOptions,
  CreateMatchOptions,
  HostCommand,
  JoinByCodeOptions,
  SpectateOptions,
} from './room.ts';
import { ServerMessage } from './server.ts';

/** JSON Schema of every room message, by name. */
export type WireSchemas = Record<string, unknown>;
interface Branch {
  readonly properties?: Record<string, { readonly const?: unknown }>;
}

/** One entry per message: a union is split by its `type`, so a new message is an added entry, not a changed one. */
export function wireSchemas(): WireSchemas {
  const out: WireSchemas = {};
  const json = (s: z.ZodType): unknown =>
    z.toJSONSchema(s, { unrepresentable: 'any', io: 'input' });
  const union = (prefix: string, u: { options: readonly z.ZodType[] }): void => {
    for (const option of u.options) {
      const schema = json(option) as Branch & { oneOf?: Branch[] };
      // A nested union (hints by concept) is split too: a new concept is a new entry.
      const branches = schema.oneOf ?? [schema];
      for (const branch of branches) {
        const consts = Object.entries(branch.properties ?? {}).flatMap(([key, p]) =>
          typeof p.const === 'string' ? [[key, p.const] as const] : [],
        );
        const type = consts.find(([key]) => key === 'type')?.[1];
        if (type === undefined) throw new Error(`${prefix}: an option without a literal type`);
        const sub = schema.oneOf === undefined ? [] : consts.filter(([key]) => key !== 'type');
        if (schema.oneOf !== undefined && sub.length === 0)
          throw new Error(`${prefix}.${type}: a branch without a tag`);
        out[[`${prefix}.${type}`, ...sub.map(([key, value]) => `${key}=${value}`)].join(':')] =
          branch;
      }
    }
  };
  union('server', ServerMessage);
  union('seat', SeatCommand);
  union('host', HostCommand);
  out['action'] = json(ActionEnvelope);
  out['rematch'] = json(RematchCommand);
  out['react'] = json(ReactCommand);
  out['join'] = json(JoinOptions);
  out['joinByCode'] = json(JoinByCodeOptions);
  out['create'] = json(CreateMatchOptions);
  out['createChallenge'] = json(CreateChallengeOptions);
  out['spectate'] = json(SpectateOptions);
  return out;
}
