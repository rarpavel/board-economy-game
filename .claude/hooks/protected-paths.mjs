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
  /(^|\/)migrations\//, // applied DB migrations
  /^tools\/reference-engine\//, // Python reference engine (R9-2)
];

/** The gate itself: CI asks for the same consent to change it (the agent hook leaves these to the usual review). */
export const GATE = [
  /^\.claude\/hooks\/protected-paths\.mjs$/,
  /^\.claude\/hooks\/protect-committed\.mjs$/,
  /^scripts\/protected-changes\.mjs$/,
  /^\.github\/workflows\/(protected-changes|auto-merge)\.yml$/,
];

/** @param {string} rel repository-relative path with `/` */
export const isProtected = (rel) => PROTECTED.some((re) => re.test(rel));

/** @param {string} rel repository-relative path with `/` */
export const isGate = (rel) => GATE.some((re) => re.test(rel));
