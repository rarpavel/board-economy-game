/**
 * The game for a virtual phone, all on this machine: the client built as the site's (its skin packs beside it, signed
 * with a key made here) on :4173 and the real server with Postgres and web push on :2567. A phone reaches both as
 * `localhost` (`adb reverse`), which browsers treat as a secure page. Needs DATABASE_URL, migrated.
 * `node e2e-phone/stand.ts` stays up until it is stopped; `--built` serves the build of the last run.
 */
import { spawn } from 'node:child_process';
import { createECDH, randomBytes } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { build } from 'vite';
import { buildPack, throwawayKeys } from '@rollisle/skins/builder';
import { packUrls } from '../src/skin/roomSkin.ts';
import { API, SITE } from './addresses.ts';

const root = join(import.meta.dirname, '..');
const out = join(root, 'dist', 'phone-stand');
process.chdir(root); // the build reads its packages' licences from here

if (!process.argv.includes('--built')) {
  const keys = throwawayKeys();
  process.env['SKIN_BUNDLE_KEY'] = keys.publicKey;
  process.env['VITE_SERVER_URL'] = API;
  rmSync(out, { recursive: true, force: true });
  await build({ root, logLevel: 'warn', build: { outDir: out } });
  for (const url of packUrls())
    await buildPack(
      join(root, '..', 'skins', 'packs', url.replace(/^\/skins\//, '')),
      join(out, 'skins'),
      keys.privateKey,
    );
}

const vapid = createECDH('prime256v1');
vapid.generateKeys();
const server = spawn('node', [join(root, '..', 'server', 'src', 'main.ts')], {
  stdio: 'inherit',
  env: {
    ...process.env,
    PORT: new URL(API).port,
    // SITE_PORTS: the same game at several addresses of this machine, a new player at each; any of them may sign in then.
    ...(process.env['SITE_PORTS'] === undefined ? { WEB_ORIGIN: SITE } : {}),
    BETTER_AUTH_SECRET: process.env['BETTER_AUTH_SECRET'] ?? randomBytes(32).toString('base64url'),
    VAPID_PUBLIC_KEY: vapid.getPublicKey('base64url'),
    // A key with a leading zero byte comes out shorter.
    VAPID_PRIVATE_KEY: Buffer.from(vapid.getPrivateKey('hex').padStart(64, '0'), 'hex').toString(
      'base64url',
    ),
    VAPID_SUBJECT: 'https://play.rollisle.com',
    // The code of the sign-in letter is read from the server here, as the e2e-db tests do.
    NODE_ENV: 'development',
    DEV_EMAIL_CODES: '1',
  },
});
server.on('exit', (code) => process.exit(code ?? 1));
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    server.kill();
    process.exit(0);
  });

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const ports = (process.env['SITE_PORTS'] ?? new URL(SITE).port).split(',').map(Number);
/** What a port adds to the page before the game starts (a walk with the game's own theme already chosen). */
const before: Readonly<Record<string, string>> = JSON.parse(process.env['SITE_BEFORE'] ?? '{}') as Record<string, string>;
for (const port of ports)
  createServer((req, res) => {
    void (async () => {
      const path = normalize(join(out, decodeURIComponent(new URL(req.url ?? '/', SITE).pathname)));
      // Any address of the game is its one page, as on the site.
      const file =
        path.startsWith(out + sep) && extname(path) !== '' && existsSync(path)
          ? path
          : join(out, 'index.html');
      res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
      res.setHeader(
        'Cache-Control',
        file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
      );
      let body: Buffer | string = await readFile(file);
      // Each address is its own icon on the Home Screen.
      if (ports.length > 1 && file.endsWith('manifest.webmanifest'))
        body = body.toString().replaceAll('"Rollisle"', `"P${port}"`);
      if (ports.length > 1 && file.endsWith('index.html'))
        body = body
          .toString()
          .replace('<title>Rollisle<', `<title>P${port}<`)
          .replace('<head>', `<head>${before[String(port)] ?? ''}`);
      res.end(body);
    })().catch(() => {
      res.statusCode = 500;
      res.end();
    });
  }).listen(port, () => console.log(`the game is at http://localhost:${port}`));
