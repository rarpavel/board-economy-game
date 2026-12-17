/**
 * Fixed fast-check seed for every property in this package, so CI is deterministic: fuzz/events.test.ts asserts
 * that the CI sample reaches every rare event kind, and with a random seed a sample may miss one (TRADE_CLOSED).
 * FC_SEED=<n> picks another seed and FC_SEED=random restores a random one for exploratory runs.
 */
import * as fc from 'fast-check';

export const DEFAULT_FC_SEED = 20261217;

const env = process.env['FC_SEED'];
if (env !== 'random')
  fc.configureGlobal({ seed: env === undefined ? DEFAULT_FC_SEED : Number(env) });
