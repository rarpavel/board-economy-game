/**
 * How many matches one server process holds within the limits of #127, measured on the VPS (docs/ops/capacity.md):
 * the largest step of the load test that passed (100 on 30.12.2026) less 30 %.
 * The only place for this number: the server refuses new matches at it (З880, only where CAPACITY_LIMIT=on, so the
 * load test's stack is never refused), and the alerts on the VPS read it from `/metrics` (`matches_capacity`).
 */
export const MATCH_CAPACITY = 70;

/** The limit new matches are refused at; null = no limit (local runs, tests, the load test). */
export function capacityFromEnv(env: NodeJS.ProcessEnv): number | null {
  return env['CAPACITY_LIMIT'] === 'on' ? MATCH_CAPACITY : null;
}
