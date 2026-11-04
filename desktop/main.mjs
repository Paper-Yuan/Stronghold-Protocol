// Desktop entry (handoff/desktop-electron/packaging.md). Electron's main process, and the only entry the packaged app
// runs: it **imports** `startServer()` from ../server/index.js.
//
// It must never fork / spawn server/index.js: that file's `isProcessEntry` guard sends a process entry through
// `runMain()` → `applyPendingUpdate(ROOT)`, which rewrites files inside the installation directory (§2.2) — an
// unacceptable self-destruct path for a desktop app. Importing it is safe: the guard keeps it from listening by itself.
//
// The two imports of the app tree (../shared/constants.js, ../server/index.js) are **delayed** (§2.5): a static import is
// resolved before any of this file runs, so a single file that is not readable at that instant ends in Electron's raw
// "A JavaScript error occurred in the main process" box with no way forward. The distribution is one 3 GB folder of
// ~57,000 files — a player who double-clicks the exe while the folder is still being extracted or copied out of the zip,
// a Desktop that a sync client has not hydrated, or an antivirus holding a file, all produce exactly that. The loader
// below retries for about 11 s (a copy that is still running usually lands in that window) and, if the file is really
// gone, replaces the stack trace with one dialog that names the missing file and what to do about it.
import { app, BrowserWindow, dialog, Menu, ipcMain, shell } from 'electron';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickPort } from './port.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LAUNCHER = path.join(HERE, 'launcher.html');

// The two cards of the startup page. The wording mirrors the Android APK's own server dialog
// (android/app/src/main/res/values/strings.xml: 单人单机模式 / 远程联机模式 / 网络与服务器设置), so the desktop build
// does not invent a second vocabulary for the same choice.
const LINKS = Object.freeze({
  local: 'http://127.0.0.1:3000/',
  remote: 'https://wei.jiangjiangze.icu/',
  backup: 'http://121.4.51.247/',
});

// --- where a link goes (LAUNCHER-IMPL-2026-11-01.md §"导航归属") -------------------------------------------------

// Only these sites belong to the player's own browser: the repository/issues, the credits page, PRTS. Everything else a
// loaded page opens — the relay's own "服务器接入" / 一键前往 buttons (window.open or target=_blank) — navigates *this*
// window. Before this, every http(s) popup went to shell.openExternal, so clicking a server on the relay left the player
// in Chrome, outside the client, with no way back (2026-11-03 report).
const EXTERNAL_SITES = Object.freeze(['github.com', 'prts.wiki', 'ganxiemingdan.jiangjiangze.icu']);

/** @param {string} raw @returns {URL | null} the URL when it is http(s), otherwise null */
function asWebUrl(raw) {
  try {
    const url = new URL(String(raw));
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** @param {URL} url @returns {boolean} true when the link belongs to EXTERNAL_SITES (the player's browser, not this window) */
function belongsToBrowser(url) {
  const host = url.hostname.toLowerCase();
  return EXTERNAL_SITES.some((site) => host === site || host.endsWith('.' + site));
}

// --- startup guard (header: the delayed imports) ---------------------------------------------------------------

/** Waits before each attempt at the app tree: 0 + 250 + 500 + 1000 + 2000 + 3000 + 4000 ms ~ 10.75 s in total. */
const STARTUP_RETRY_MS = Object.freeze([0, 250, 500, 1000, 2000, 3000, 4000]);

/** @type {string} */
let APP_VERSION = '';
/** @type {null | ((opts?: { port?: number, host?: string, quiet?: boolean }) => Promise<any>)} */
let startServer = null;

/** The startup log beside the app's user data (startup.log), LOCALAPPDATA or TEMP when userData is unusable. */
function startupLogPath() {
  try {
    return path.join(app.getPath('userData'), 'startup.log');
  } catch {
    return path.join(process.env.LOCALAPPDATA || process.env.TEMP || '.', 'stronghold-desktop-startup.log');
  }
}

/**
 * Append one line to the startup log. Never throws: a log that cannot be written must not hide the dialog.
 * @param {string} text
 * @returns {Promise<string>} the log path (so the dialog can name it even when the write failed)
 */
async function noteStartup(text) {
  const file = startupLogPath();
  try {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `${new Date().toISOString()} ${text.replace(/\n/g, '\n  ')}\n`, { flag: 'a' });
  } catch {
    // keep going: the dialog still tells the player where to look
  }
  return file;
}

/** The path inside an ESM "Cannot find module '<path>'" message, or '' for every other failure. */
function missingPathOf(cause) {
  const match = /Cannot find module '([^']+)'/.exec(String((cause && cause.message) || ''));
  return match ? match[1] : '';
}

/**
 * Load the app tree, retrying while a file is merely "not there yet".
 * Only ERR_MODULE_NOT_FOUND is retried: a syntax error, a permission failure or a module that threw while loading gives
 * the same answer on the next attempt. Whatever already loaded stays loaded, so a retry re-resolves only the specifier
 * that failed.
 */
async function loadRuntime() {
  let last = null;
  let attempts = 0;
  for (const wait of STARTUP_RETRY_MS) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    attempts += 1;
    try {
      const constants = await import('../shared/constants.js');
      const server = await import('../server/index.js');
      APP_VERSION = constants.APP_VERSION;
      startServer = server.startServer;
      if (last) await noteStartup(`startup recovered on attempt ${attempts}: ${last.message}`);
      return;
    } catch (cause) {
      last = cause;
      if (!cause || cause.code !== 'ERR_MODULE_NOT_FOUND') break;
    }
  }
  throw last;
}

/**
 * The one dialog a player gets when the app tree is not readable: what is missing, what usually causes it, where the log
 * is. Ends the process.
 * @param {any} cause
 */
async function reportStartupFailure(cause) {
  const missing = missingPathOf(cause);
  const where = missing || String((cause && cause.message) || cause || 'unknown error');
  const log = await noteStartup(`startup failed after ${STARTUP_RETRY_MS.length} attempts: ${where}\n${(cause && cause.stack) || ''}`);
  console.error(`[desktop] startup failed: ${where}`);
  const text = [
    '主进程读不到程序文件，客户端无法启动。',
    '',
    `缺少：${where}`,
    '',
    `已按 0 / 0.25 / 0.5 / 1 / 2 / 3 / 4 秒的间隔重试 ${STARTUP_RETRY_MS.length} 次（约 11 秒）仍然失败。常见原因，按可能性排序：`,
    '1. 解压或复制还没结束：整包约 3 GB、近 6 万个文件，还没等它完成就双击 exe 就会这样。等复制彻底结束再打开。',
    '2. 覆盖式更新只解压了一部分，或解压工具报了错被忽略。删掉整个目录，用同一个 zip 重新完整解压。',
    '3. 目录放在 OneDrive 之类的按需下载同步盘里，文件当时还不在本地。把整个目录移到本地磁盘再打开。',
    '4. 杀毒软件把 .js 当成可疑文件隔离了。把目录加进白名单后重新解压。',
    '',
    '如果反复出现，把这个日志文件发给作者：',
    log,
  ].join('\n');
  try {
    dialog.showErrorBox('卫戍协议：盟约 — 启动失败', text);
  } catch {
    // no window system at all (rare): the stderr line above is the record
  }
  app.exit(1);
}

/** @type {BrowserWindow | null} */
let win = null;
/** @type {Awaited<ReturnType<typeof startServer>> | null} */
let srv = null;
/** @type {Promise<{ ok: boolean, url?: string, port?: number, error?: string }> | null} */
let starting = null;

// A room's match host defaults to `child_process.fork(process.execPath)`, and in Electron that is electron.exe (which
// cannot take the child host's `--permission` flags). A worker thread keeps the desktop app self-contained; the cost is
// that an out-of-memory abort in a worker ends the whole app (server/match/host/index.js header). Set by the host
// environment to override.
if (!process.env.SP_MATCH_HOST) process.env.SP_MATCH_HOST = 'worker';

/**
 * Start the local server in this process, on the first free port of 3000…3010 (then any port).
 * @returns {Promise<{ ok: boolean, url?: string, port?: number, error?: string }>}
 */
async function startLocal() {
  if (srv) return { ok: true, url: `http://127.0.0.1:${srv.port}/`, port: srv.port };
  if (starting) return starting;
  starting = (async () => {
    const first = await pickPort();
    const candidates = first === 0 ? [0] : [...new Set([first, ...Array.from({ length: 11 }, (_, i) => 3000 + i), 0])];
    let lastError = null;
    for (const port of candidates) {
      try {
        // Loopback only: the local card is a single-machine server, and binding `::` makes Windows pop a firewall
        // prompt on first run (§2.2). A LAN host sets HOST=0.0.0.0 itself.
        srv = await startServer({ port, host: '127.0.0.1', quiet: true });
        console.log(`[desktop] local server ${srv.url}`);
        return { ok: true, url: `http://127.0.0.1:${srv.port}/`, port: srv.port };
      } catch (cause) {
        lastError = cause;
        console.warn(`[desktop] port ${port} refused: ${cause && cause.message}`);
      }
    }
    return { ok: false, error: String((lastError && lastError.message) || lastError || 'no port') };
  })();
  try {
    return await starting;
  } finally {
    starting = null;
  }
}

/** Close the in-process server (the remote card does this before it connects). */
async function stopLocal() {
  if (!srv) return;
  const running = srv;
  srv = null;
  try {
    await running.close();
    console.log('[desktop] local server closed');
  } catch (cause) {
    console.warn(`[desktop] close failed: ${cause && cause.message}`);
  }
}

/**
 * Show a remote server, stopping the local one first (§"连远程时停本地").
 * @param {string} raw the address typed on the second card
 */
async function connectRemote(raw) {
  const text = String(raw || '').trim() || LINKS.remote;
  // The launcher's placeholder offers bare `100.127.8.41:3000` / `192.168.1.100:3000`, and `new URL()` reads that host as
  // a *protocol* — so complete the scheme here instead of answering "unsupported: 192.168.1.100:".
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) && !/^https?:\/\//i.test(text)) return { ok: false, error: `unsupported: ${text}` };
  const url = asWebUrl(/^https?:\/\//i.test(text) ? text : 'http://' + text);
  if (!url) return { ok: false, error: `invalid url: ${text}` };
  await stopLocal();
  await win?.loadURL(url.href);
  return { ok: true, url: url.href };
}

function showLauncher() {
  return win?.loadFile(LAUNCHER);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: '#0b0d12',
    title: `卫戍协议：盟约 v${APP_VERSION}`,
    show: false,
    webPreferences: {
      preload: path.join(HERE, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.once('ready-to-show', () => win?.show());
  // A page's window.open / target=_blank: a server link stays in this window (the window *is* the client — the relay's
  // "服务器接入" used to land in Chrome), a known external site goes to the player's browser, never a second window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    const target = asWebUrl(url);
    if (target && !belongsToBrowser(target)) {
      win?.loadURL(target.href).catch((cause) => console.warn('[desktop] open in window failed ' + target.href + ': ' + (cause && cause.message)));
    } else if (target) {
      shell.openExternal(target.href);
    }
    return { action: 'deny' };
  });
  // Same-window navigation: http(s) only (a remote page must never walk off to file:// or an app protocol).
  win.webContents.on('will-navigate', (event, url) => {
    if (asWebUrl(url)) return;
    event.preventDefault();
    if (/^(mailto|tel):/i.test(url)) shell.openExternal(url);
  });
  // F5 / Shift+F5: the menu owns Ctrl+R; a custom menu has no Chromium reload accelerators of its own.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.key !== 'F5') return;
    event.preventDefault();
    if (input.shift || input.control) win?.webContents.reloadIgnoringCache();
    else win?.webContents.reload();
  });
  win.on('closed', () => {
    win = null;
  });
  return win;
}

function buildMenu() {
  // The only new chrome: a way back to the startup page after a server is loaded (the loaded page has no desktop
  // bridge on purpose — preload.mjs only exposes it to file:// pages), plus the four controls a page shown in this
  // window needs once the window *is* the browser: 刷新 / 强制刷新 / 后退 / 前进, and the escape hatch back out to the
  // system browser. The label reuses the APK's own string; the rest is plain Chinese, no t() (desktop-only chrome).
  const history = () => win?.webContents.navigationHistory;
  const menu = Menu.buildFromTemplate([
    {
      label: '网络与服务器设置',
      submenu: [
        { label: '网络与服务器设置', accelerator: 'CmdOrCtrl+Shift+L', click: () => showLauncher() },
        { type: 'separator' },
        { label: '刷新', accelerator: 'CmdOrCtrl+R', click: () => win?.webContents.reload() },
        { label: '强制刷新', accelerator: 'CmdOrCtrl+Shift+R', click: () => win?.webContents.reloadIgnoringCache() },
        { label: '后退', accelerator: 'Alt+Left', click: () => { if (history()?.canGoBack()) history()?.goBack(); } },
        { label: '前进', accelerator: 'Alt+Right', click: () => { if (history()?.canGoForward()) history()?.goForward(); } },
        { type: 'separator' },
        {
          label: '在浏览器中打开当前页面',
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => {
            const current = win?.webContents.getURL() || '';
            if (/^https?:/i.test(current)) shell.openExternal(current);
          },
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

// The bridge belongs to the launcher only. A remote server's own page is loaded in this same window, and a page from
// the Internet must never be able to start a server or navigate the shell, so every handler checks the sender's origin
// (the preload's sandbox cannot be trusted to describe itself).
const fromLauncher = (event) => String(event.senderFrame?.url || '').startsWith('file://');
const launcherOnly = (handler) => (event, ...args) => (fromLauncher(event) ? handler(...args) : { ok: false, error: 'not the launcher' });

ipcMain.handle('desktop:info', () => ({
  version: APP_VERSION,
  local: LINKS.local,
  remote: LINKS.remote,
  backup: LINKS.backup,
}));
ipcMain.handle('desktop:start-local', launcherOnly(() => startLocal()));
ipcMain.handle('desktop:connect-remote', launcherOnly((url) => connectRemote(url)));
ipcMain.handle('desktop:launcher', launcherOnly(() => showLauncher()));
ipcMain.handle('desktop:open-external', launcherOnly((url) => {
  if (/^https?:/.test(String(url))) shell.openExternal(String(url));
  return { ok: true };
}));

// Before the single-instance lock and before any window: `APP_VERSION` and `startServer` come from the delayed imports
// (header). A failure is terminal — reportStartupFailure shows the one dialog, writes the log and app.exit(1)s.
const startupFailure = await loadRuntime().then(() => null, (cause) => cause || new Error('unknown startup failure'));
if (startupFailure) {
  await reportStartupFailure(startupFailure);
  process.exit(1); // only reached if app.exit() ever returns
}

if (!app.requestSingleInstanceLock()) {
  // A second launch focuses the first window instead of racing it for port 3000.
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(async () => {
    buildMenu();
    const w = createWindow();
    // `--sp-screenshot=` first: bare `--screenshot` is Chromium's own headless switch and a launcher that inherits
    // ELECTRON_RUN_AS_NODE (the DSH host exports it) hands the whole argv to Node, which rejects it as "bad option".
    const shotArg = process.argv.find((arg) => arg.startsWith('--sp-screenshot=') || arg.startsWith('--screenshot='));
    const shotPath = shotArg ? shotArg.slice(shotArg.indexOf('=') + 1) : null;
    const delayArg = process.argv.find((arg) => arg.startsWith('--sp-shot-delay='));
    const shotDelay = delayArg ? Number(delayArg.slice('--sp-shot-delay='.length)) || 5000 : 5000;
    const localFirst = process.argv.includes('--local');

    if (localFirst) {
      const result = await startLocal();
      if (result.ok) await w.loadURL(result.url);
      else await w.loadFile(LAUNCHER);
    } else {
      await w.loadFile(LAUNCHER);
    }
    if (shotPath) console.log(`[desktop] window url ${w.webContents.getURL()}`);

    if (shotPath) {
      // Smoke-test hook (packaging.md §7: the native window is not otherwise capturable): the page has already
      // finished loading above, so give its art and fonts a moment, capture the real Electron window, then exit.
      // `--local` is what a player does with the highlighted first card.
      setTimeout(async () => {
        try {
          const image = await w.webContents.capturePage();
          await writeFile(shotPath, image.toPNG());
          console.log(`[desktop] screenshot ${shotPath}`);
        } catch (cause) {
          console.error(`[desktop] screenshot failed: ${cause && cause.message}`);
        } finally {
          await stopLocal();
          app.quit();
        }
      }, shotDelay);
    }
  });

  app.on('window-all-closed', async () => {
    await stopLocal();
    app.quit();
  });
}
