/** Build-time variables of the client (Vite replaces `import.meta.env.X` with the value, so unset ones fold away). */
interface ImportMetaEnv {
  /** issue 74: DSN of the browser Sentry project; unset = no SDK in the build. */
  readonly VITE_SENTRY_DSN?: string;
  /** issue 74: release name in Sentry (the commit). */
  readonly VITE_RELEASE?: string;
  /** issue 74: `production` or `staging`; defaults to Vite's mode. */
  readonly VITE_SENTRY_ENVIRONMENT?: string;
  /** #77 decision 7: directory of the published skin packs (`<skinId>/<version>/`); unset = no pack, the grey board. */
  readonly VITE_SKINS_URL?: string;
  /** ADR 0011: the site's origin, only in the build that lies inside the iPhone app (app/siteOrigin.ts). */
  readonly VITE_SITE_ORIGIN?: string;
}
