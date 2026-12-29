/**
 * The address of the game for people outside this device. The iPhone app carries this client inside it (apps/ios,
 * ADR 0011), so its page lives at `capacitor://localhost`: links it sends, and pages it hands to the browser, must name
 * the site instead. The site's own build has no `VITE_SITE_ORIGIN`, and there the page's address is the site.
 */

/** The site of a client that lies inside an app; null for a client the site served. */
export function bundledSite(): string | null {
  const site = import.meta.env.VITE_SITE_ORIGIN;
  return site === undefined || site === '' ? null : site;
}

export function siteOrigin(): string {
  return bundledSite() ?? location.origin;
}
