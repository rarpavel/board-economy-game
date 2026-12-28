/**
 * The desktop shell (ADR 0010, ADR 0002): the game at play.rollisle.com in its own window. The page gets nothing from
 * Node or Electron: no preload, context isolation and the sandbox on. Anything that is not the game opens in the
 * player's browser.
 */
const { app, BrowserWindow, Menu, session, shell } = require('electron');
const path = require('node:path');

const SITE = 'https://play.rollisle.com';
const OFFLINE = path.join(__dirname, 'offline.html');
/** What the game asks a browser for: copying an invite link and keeping the screen on during a match. */
const GRANTED = new Set(['clipboard-sanitized-write', 'screen-wake-lock', 'fullscreen']);

/** @param {string | undefined} url */
const isSite = (url) => {
  try {
    return new URL(url ?? '').origin === SITE;
  } catch {
    return false;
  }
};

/** @param {string} url */
function openOutside(url) {
  // Only web and mail links: another scheme could start a program on this computer.
  if (/^(https|mailto):/i.test(url)) void shell.openExternal(url);
}

function createWindow() {
  const win = new BrowserWindow({
    title: 'Rollisle',
    width: 1280,
    height: 832,
    minWidth: 380,
    minHeight: 600,
    backgroundColor: '#fbf6ee',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const page = win.webContents;
  page.setWindowOpenHandler(({ url }) => {
    openOutside(url);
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
    if (isMainFrame && code !== -3) void win.loadFile(OFFLINE);
  });
  page.on('render-process-gone', (_e, details) => {
    if (details.reason !== 'clean-exit') void win.loadURL(SITE).catch(() => undefined);
  });
  void win.loadURL(SITE).catch(() => undefined);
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
  app.userAgentFallback = `${app.userAgentFallback} RollisleApp/1`;
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win === undefined) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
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
    createWindow();
  });
}
