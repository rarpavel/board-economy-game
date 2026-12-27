// protected-paths.mjs: the paths whose committed files are not changed without the human's consent.
// Read by the agent hook (protect-committed.mjs) and by CI (scripts/protected-changes.mjs, «Protected changes»).
// New files in these places are always allowed; a change to or removal of a committed one is not.

/** Tests, reference snapshots and golden replays: CI holds a PR that changes a committed one (needsConsent). */
export const CONSENT = [
  /\.(test|spec|e2e)\.[cm]?[jt]sx?$/, // unit and e2e tests next to code
  /(^|\/)(test|tests|e2e|e2e-[a-z]+)\//, // test directories (e2e, e2e-scripted, e2e-bench …) and their snapshots
  /(^|\/)__snapshots__\//, // Vitest snapshots
  /-snapshots\//, // Playwright reference screenshots
  /(^|\/)golden\//, // golden replays (conformance)
];

/** What the agent hook blocks once committed: the above, applied migrations and the reference engine. */
export const PROTECTED = [
  ...CONSENT,
  /(^|\/)migrations\//, // applied DB migrations
  /^tools\/reference-engine\//, // Python reference engine (R9-2)
];

/** @param {string} rel repository-relative path with `/` */
export const isProtected = (rel) => PROTECTED.some((re) => re.test(rel));

/** @param {string} rel repository-relative path with `/` */
export const needsConsent = (rel) => CONSENT.some((re) => re.test(rel));
