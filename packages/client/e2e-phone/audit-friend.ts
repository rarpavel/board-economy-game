/**
 * On this branch only, not for main. The other person for the iPhone walk (tools/ios-audit): a desktop browser on this
 * Mac that does what the walk asks through files in /tmp/a5/cmd (`N.cmd` in, `N.out` back).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { API } from './addresses.ts';
import { membersOf, move, newFriend, openRoom, toHub, type Friend } from './friend.ts';

const dir = '/tmp/a5/cmd';
mkdirSync(dir, { recursive: true });
mkdirSync('/tmp/a5/shots', { recursive: true });
mkdirSync('/tmp/a5/trees', { recursive: true });
async function start(): Promise<Friend> {
  for (let i = 1; ; i += 1) {
    try {
      return await newFriend('friend');
    } catch (e) {
      console.log(`try ${String(i)}: ${String(e).slice(0, 400)}`);
      if (i === 8) throw e;
      await new Promise((r) => setTimeout(r, 15_000));
    }
  }
}
const friend = await start();
console.log('the friend is on the hub');
let playUntil = 0;
let shots = 0;

async function answer(cmd: string): Promise<string> {
  const [what = '', arg = ''] = cmd.trim().split(/\s+/);
  const page = friend.page;
  switch (what) {
    case 'room':
      playUntil = 0;
      await toHub(page);
      return await openRoom(page, 15);
    case 'members':
      return String(await membersOf(page).count());
    case 'start':
      await page.getByRole('button', { name: 'Старт' }).click();
      return 'started';
    case 'play':
      playUntil = Date.now() + Number(arg) * 1000;
      return 'playing';
    case 'giveup':
      playUntil = 0;
      await new Promise((r) => setTimeout(r, 1500));
      await page.getByTestId('menu-open').click();
      await page.getByRole('button', { name: 'Здатися', exact: true }).click();
      await page.getByTestId('match-confirm-confirm').click();
      return 'gave up';
    case 'code': {
      const res = await fetch(`${API}/dev/last-email-code?email=${encodeURIComponent(arg)}`);
      return ((await res.json()) as { code?: string }).code ?? '';
    }
    default:
      return `unknown: ${what}`;
  }
}

const done = new Set<string>();
for (;;) {
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.cmd')).sort()) {
    if (done.has(file)) continue;
    done.add(file);
    const out = join(dir, file.replace(/\.cmd$/, '.out'));
    if (existsSync(out)) continue;
    const cmd = readFileSync(join(dir, file), 'utf8');
    let text: string;
    try {
      text = await answer(cmd);
    } catch (e) {
      text = `failed: ${String(e).slice(0, 300)}`;
    }
    console.log(`${cmd.split(' ')[0] ?? ''} → ${cmd.startsWith('code') ? `${text.length} chars` : text}`);
    shots += 1;
    await friend.page.screenshot({ path: `/tmp/a5/shots/friend-${String(shots).padStart(2, '0')}-${cmd.split(' ')[0] ?? ''}.png` }).catch(() => undefined);
    writeFileSync(out, text);
  }
  if (Date.now() < playUntil) await move(friend.page).catch(() => false);
  await new Promise((r) => setTimeout(r, 400));
}
