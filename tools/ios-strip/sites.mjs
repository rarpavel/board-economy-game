// Throwaway check (З1031): the same build served as several home-screen apps, one port each, on this machine.
import { appendFileSync, cpSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const [root, log] = process.argv.slice(2);
const HUB = { 'rl.onboarded': '1' };
const WATER = 'html,body{background:#4c9a9f!important}';
const SITES = [
  ['Before', 4174, 'before', {}],
  ['After', 4173, 'after', {}],
  ['Dark', 4175, 'after', { 'rl.theme': 'dark' }],
  ['HubBody', 4176, 'after', HUB, `<style>${WATER}</style>`],
  ['HubFixed', 4177, 'after', HUB, `<style>body::before{content:'';position:fixed;inset:0 0 auto;height:8px;background-color:#4c9a9f}</style>`],
  ['HubTrans', 4178, 'after', HUB, `<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`],
  ['HubLate', 4179, 'after', HUB, `<script>addEventListener('load',()=>setTimeout(()=>{const e=document.createElement('style');e.textContent='${WATER}';document.head.append(e)},6000))</script>`],
];
for (const [name, port, from, keys, extra = ''] of SITES) {
  const dir = join(root, `site-${name}`);
  cpSync(join(root, from), dir, { recursive: true });
  const m = join(dir, 'manifest.webmanifest');
  writeFileSync(m, readFileSync(m, 'utf8').replaceAll('"Rollisle"', `"${name}"`));
  const i = join(dir, 'index.html');
  const head = `<head><script>for(const[k,v]of Object.entries(${JSON.stringify(keys)}))localStorage.setItem(k,v);
addEventListener('load',()=>setTimeout(()=>{const d=document.createElement('div');d.style.cssText='position:fixed;height:env(safe-area-inset-top)';document.body.append(d);
const b=document.querySelector('.rl-onb-bar');fetch('/debug?'+encodeURIComponent(JSON.stringify({standalone:navigator.standalone,mode:matchMedia('(display-mode: standalone)').matches,
callout:CSS.supports('-webkit-touch-callout: none'),inset:d.offsetHeight,inner:innerHeight,screen:screen.height,ua:navigator.userAgent,
bar:b&&getComputedStyle(b).display+' '+getComputedStyle(b).height+' '+getComputedStyle(b).backgroundColor,body:getComputedStyle(document.body).backgroundColor})));d.remove()},4000))</script>${extra}`;
  writeFileSync(i, readFileSync(i, 'utf8').replace('<head>', head).replace('<title>Rollisle<', `<title>${name}<`));
  createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/debug') {
      appendFileSync(log, `${name} ${decodeURIComponent(u.search.slice(1))}\n`);
      return res.end();
    }
    let f = join(dir, normalize(u.pathname));
    if (!f.startsWith(dir) || !existsSync(f) || statSync(f).isDirectory()) f = i;
    res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(f));
  }).listen(port);
}
