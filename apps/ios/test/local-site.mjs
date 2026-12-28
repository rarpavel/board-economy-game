/**
 * Points a synced app at the test's own site and server on this machine, over plain http: `node test/local-site.mjs
 * http://localhost:4173`. It changes Info.plist and the synced config, so it is for a throwaway checkout (CI) only.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const site = new URL(process.argv[2] ?? '');
const app = join(import.meta.dirname, '..', 'xcode', 'App', 'App');

const plist = join(app, 'Info.plist');
const before = readFileSync(plist, 'utf8');
const after = before.replace(
  '<string>https://play.rollisle.com</string>',
  `<string>${site.origin}</string>
	<key>NSAppTransportSecurity</key>
	<dict>
		<key>NSAllowsLocalNetworking</key>
		<true/>
	</dict>`,
);
if (after === before) throw new Error('Info.plist has no address of the site');
writeFileSync(plist, after);

const config = join(app, 'capacitor.config.json');
const settings = JSON.parse(readFileSync(config, 'utf8'));
settings.server.allowNavigation = [site.hostname];
writeFileSync(config, JSON.stringify(settings, null, 2));
