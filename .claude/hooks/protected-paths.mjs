// protected-paths.mjs: the one list of paths whose committed files are not changed without the human's consent.
// Read by the agent hook (protect-committed.mjs) and by CI (scripts/protected-changes.mjs, «Protected changes»).
// New files in these places are always allowed; a change to or removal of a committed one is not.

/** Committed tests, reference snapshots, golden replays, applied migrations and the reference engine. */
export const PROTECTED = [
  /\.(test|spec|e2e)\.[cm]?[jt]sx?$/, // unit and e2e tests next to code
  /(^|\/)(test|tests|e2e|e2e-[a-z]+)\//, // test directories (e2e, e2e-scripted, e2e-bench …) and their snapshots
  /(^|\/)__snapshots__\//, // Vitest snapshots
  /-snapshots\//, // Playwright reference screenshots
  /(^|\/)golden\//, // golden replays (conformance)
  /(^|\/)migrations\/(?!meta\/_journal\.json$)/, // applied DB migrations (drizzle-kit appends to the journal)
  /\.test-util\.[cm]?[jt]sx?$/, // shared test helpers next to code
  /^tools\/reference-engine\//, // Python reference engine (R9-2)
];

/**
 * Files whose change could switch the gate or the tests off without touching a protected file: the gate itself, every
 * workflow (one could merge its own PR), the hook's registration, and what decides which tests run. CI asks for the
 * same consent to change them; the agent hook leaves them to the usual review.
 */
export const GATE = [
  /^\.claude\/hooks\//,
  /^\.claude\/settings\.json$/,
  /^scripts\/protected-(changes\.mjs|changes\.d\.mts|gate\.sh)$/,
  /^\.github\/workflows\//,
  /^\.nvmrc$/,
  /(^|\/)(vitest|playwright)(\.[a-z]+)*\.config\.[cm]?[jt]s$/,
  /^tools\/golden-export\//,
];

/** @param {string} rel repository-relative path with `/` */
export const isProtected = (rel) => PROTECTED.some((re) => re.test(rel));

/** @param {string} rel repository-relative path with `/` */
export const isGate = (rel) => GATE.some((re) => re.test(rel));
