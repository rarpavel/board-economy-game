/**
 * The desktop shell (ADR 0010, ADR 0002): the game at play.rollisle.com in its own window. The page gets nothing from
 * Node or Electron: no preload, context isolation and the sandbox on. Anything that is not the game opens in the
 * player's browser.
 */
const { app, BrowserWindow, Menu, Notification, nativeTheme, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const SITE = 'https://play.rollisle.com';
const OFFLINE = path.join(__dirname, 'offline.html');
/**
 * What the game asks a browser for: copying an invite link, keeping the screen on during a match, «Твій хід» while the
 * window is minimized. The game takes the notifications for a sign that the shell knows `FRONT` too.
 */
const GRANTED = new Set([
  'clipboard-sanitized-write',
  'screen-wake-lock',
  'fullscreen',
  'notifications',
]);
/**
 * The window name the game opens on a tap on its notification (packages/client/src/push/appNotice.ts): a page cannot
 * restore its own minimized window.
 */
const FRONT = 'rollisle-front';

/** @param {string | undefined} url */
const isSite = (url) => {
  try {
    return new URL(url ?? '').origin === SITE;
  } catch {
    return false;
  }
};

/**
 * «Тема» of the game (packages/client/src/settings/theme.ts). The page keeps the choice; a copy lies here, so that the
 * window has the right colour before the page has drawn. The game sets its `theme-color` with the theme.
 */
const themeFile = () => path.join(app.getPath('userData'), 'rollisle-theme');

function themeIsDark() {
  let choice = 'light';
  try {
    choice = fs.readFileSync(themeFile(), 'utf8');
  } catch {
    // The first start: light, as the game.
  }
  return choice === 'dark' || (choice === 'system' && nativeTheme.shouldUseDarkColors);
}

/** The page's background in both themes (packages/client/index.html). */
const pageColor = () => (themeIsDark() ? '#1f1915' : '#fbf6ee');

/** @param {Electron.BrowserWindow} win */
async function keepTheme(win) {
  try {
    // The page says itself that it is the game: after a load that failed, «No connection» takes its place at any moment.
    /** @type {unknown} */
    const choice = await win.webContents.executeJavaScript(
      `location.origin === '${SITE}' ? (localStorage.getItem('rl.theme') ?? 'light') : null`,
    );
    if (choice === null || win.isDestroyed()) return;
    fs.writeFileSync(themeFile(), choice === 'dark' || choice === 'system' ? choice : 'light');
    win.setBackgroundColor(pageColor());
  } catch {
    // The page went away meanwhile, or the disk is full: the last colour stays.
  }
}

/** @param {Electron.BrowserWindow} win */
function toFront(win) {
  if (win.isMinimized()) win.restore();
  win.show();
  app.focus({ steal: true });
}

/** @param {string} url */
function openOutside(url) {
  // Only web and mail links: another scheme could start a program on this computer.
  if (/^(https|mailto):/i.test(url)) void shell.openExternal(url);
}

/**
 * The way back from Google, `com.ralevio.rollisle://signin?code=…` or `?error=…`, as the page's fragment. Any program or
 * page can open this address, so only a well-formed code or a known error goes on, and the server takes the code from
 * the session that began the sign-in alone (packages/client/src/net/appSocial.ts).
 * @param {string} url
 */
function signInFragment(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'com.ralevio.rollisle:' || u.host !== 'signin') return null;
  const code = u.searchParams.get('code') ?? '';
  const error = u.searchParams.get('error') ?? '';
  if (/^[A-Za-z0-9]{32}$/.test(code)) return `app=${code}`;
  return error === 'cancelled' || error === 'failed' ? `app-error=${error}` : null;
}

/**
 * Windows starts the app with the address as an argument (windows.nsh).
 * @param {string[]} argv
 */
const addressIn = (argv) => argv.find((a) => a.startsWith('com.ralevio.rollisle:')) ?? '';

/** @param {string} fragment */
const startWith = (fragment) => `${SITE}/auth-return.html#${fragment}`;

/** @param {string} url */
async function signInReturn(url) {
  const fragment = signInFragment(url);
  if (fragment === null) return;
  await app.whenReady();
  const open = BrowserWindow.getAllWindows()[0];
  if (open === undefined) return createWindow(startWith(fragment));
  toFront(open);
  const taken =
    isSite(open.webContents.getURL()) &&
    (await open.webContents
      .executeJavaScript(
        `typeof rollisleSignInReturn === 'function' && rollisleSignInReturn('${fragment}')`,
      )
      .catch(() => false));
  // The page is not the game right now (offline, still loading): it starts with the code.
  if (taken !== true) void open.loadURL(startWith(fragment)).catch(() => undefined);
}

function createWindow(url = SITE) {
  const win = new BrowserWindow({
    title: 'Rollisle',
    width: 1280,
    height: 832,
    minWidth: 380,
    minHeight: 600,
    backgroundColor: pageColor(),
    // Windows: the menu shows on Alt, its shortcuts always work.
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const page = win.webContents;
  page.setWindowOpenHandler(({ url, frameName }) => {
    if (frameName === FRONT && isSite(url)) toFront(win);
    else openOutside(url);
    return { action: 'deny' };
  });
  /** @param {{ url: string, isMainFrame: boolean, preventDefault: () => void }} e */
  const guard = (e) => {
    if (!e.isMainFrame || isSite(e.url)) return;
    e.preventDefault();
    openOutside(e.url);
  };
  page.on('will-navigate', guard);
  page.on('will-redirect', guard);
  page.on('did-fail-load', (_e, code, _text, _url, isMainFrame) => {
    // -3: the load was replaced by another one, not a failure.
    if (isMainFrame && code !== -3)
      void win.loadFile(OFFLINE, themeIsDark() ? { hash: 'dark' } : {});
  });
  page.on('did-change-theme-color', () => void keepTheme(win));
  // From «dark» to «as in the system» on a dark computer no colour changes, so the choice is read here too.
  win.on('blur', () => void keepTheme(win));
  const repaint = () => win.setBackgroundColor(pageColor());
  nativeTheme.on('updated', repaint);
  win.on('closed', () => nativeTheme.off('updated', repaint));
  page.on('render-process-gone', (_e, details) => {
    if (details.reason !== 'clean-exit') void win.loadURL(SITE).catch(() => undefined);
  });
  void win.loadURL(url).catch(() => undefined);
}

function setMenu() {
  /** @type {Electron.MenuItemConstructorOptions[]} */
  const menu = [
    ...(process.platform === 'darwin' ? [{ role: /** @type {const} */ ('appMenu') }] : []),
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // The game knows its shells by this mark (packages/client/src/app/nativeApp.ts).
  app.userAgentFallback = `${app.userAgentFallback} RollisleApp/1.1`;
  // The taskbar takes the running app and its shortcut for one (electron-builder.yml `appId`); only Windows has this.
  app.setAppUserModelId('com.ralevio.rollisle');
  app.on('second-instance', (_e, argv) => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win !== undefined) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
    void signInReturn(addressIn(argv));
  });
  // macOS hands over the address the player's browser opened, also the one that started the app.
  app.on('open-url', (e, url) => {
    e.preventDefault();
    void signInReturn(url);
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
  // macOS asks the player to allow notifications at their first use: here, when they first leave the app, and not at
  // the first turn they would then miss.
  app.once('did-resign-active', () => Notification.isSupported());
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  void app.whenReady().then(() => {
    const ses = session.defaultSession;
    ses.setPermissionRequestHandler((_page, permission, done, details) =>
      done(GRANTED.has(permission) && isSite(details.requestingUrl)),
    );
    ses.setPermissionCheckHandler(
      (_page, permission, origin) => GRANTED.has(permission) && isSite(origin),
    );
    setMenu();
    const fragment = signInFragment(addressIn(process.argv));
    createWindow(fragment === null ? SITE : startWith(fragment));
  });
}
