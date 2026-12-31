import { app, BrowserWindow, ipcMain, nativeTheme, powerMonitor, screen, type IpcMainEvent } from 'electron';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { logFile, petDir, pidFile, sessionsDir, settingsFile, summariesFile, usageFile } from '../shared/paths';
import { buildView } from '../shared/status';
import { isTheme } from '../shared/theme';
import type { PetFrame, SessionRecord } from '../shared/types';
import type { Usage } from '../shared/usage';
import { parseUsage, usageBars } from '../shared/usagebars';
import { effectiveState, isStale, pickMostUrgent, type SeenMap } from '../shared/urgency';
import { DragController } from './drag';
import { HideTimer } from './hide';
import { pruneOldFiles } from './housekeeping';
import { isFinitePoint, isInteractiveArg, savedPosition, validCardRect } from './guards';
import { jumpTo } from './jump';
import { MENU_W, buildMenuModel, menuHeight, menuPosition, validSessionId } from './menu';
import { isBuried } from './ontop';
import { PetLog } from './petlog';
import { SessionWatcher } from './sessions';
import { PaintWatchdog } from './watchdog';
import { PET_RECT, WINDOW_SIZE, anchorOf, loadSettings, placeWindow, reclampForCard, saveSettings, type PetSettings, type Rect } from './settings';
import { SummaryCache, summaryKey } from './summary/cache';
import { SingleFlight } from './summary/flight';
import { ReadRetries } from './summary/retries';
import { runSummary } from './summary/run';
import { buildSummaryPrompt, firstLine, parseLastTurn } from './summary/transcript';

let win: BrowserWindow | null = null;
let menuWin: BrowserWindow | null = null;
let usage: Usage | null = null;
let settings: PetSettings;
let summaries: SummaryCache;
let sessions: SessionRecord[] = [];
let live: SessionRecord[] = [];
let top: SessionRecord | null = null;
const seen: SeenMap = {};
const fallbackText = new Map<string, string>();
const flight = new SingleFlight();
const failed = new Set<string>();
const reads = new ReadRetries();
const hide = new HideTimer();
const paint = new PaintWatchdog(Date.now());
let screenLocked = false;
const log = new PetLog(logFile());

// Logs and swallows errors from timers and callbacks so they never escape as uncaught exceptions.
function guard(where: string, fn: () => void): void {
  try { fn(); } catch (e) { console.error(`[claude-pet] ${where} failed:`, (e as Error)?.message ?? e); }
}

function persist(): void {
  guard('save settings', () => saveSettings(settingsFile(), settings));
}

function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

function readTurn(s: SessionRecord) {
  try { return parseLastTurn(readFileSync(s.transcriptPath, 'utf8')); } catch { return null; }
}

function doneText(s: SessionRecord): string | null {
  const key = summaryKey(s.sessionId, s.workStart);
  const cached = summaries.get(key);
  if (cached) return cached;
  const fallback = fallbackText.get(key);
  if (fallback) return fallback;
  // Only a non-empty first line is cached. A failed read is retried on later refreshes (see ReadRetries).
  const text = reads.attempt(key, () => {
    const turn = readTurn(s);
    return turn ? firstLine(turn.reply) : null;
  });
  if (text) fallbackText.set(key, text);
  return text;
}

function ensureSummaries(): void {
  if (!settings.summaries) return;
  for (const s of live) {
    if (s.state !== 'done' || !s.transcriptPath) continue;
    const key = summaryKey(s.sessionId, s.workStart);
    if (summaries.get(key) || flight.busy(key) || failed.has(key)) continue;
    const turn = reads.attempt(key, () => readTurn(s));
    if (!turn) continue;
    flight.start(key, () => runSummary(buildSummaryPrompt(turn)).then((text) => {
      if (text) summaries.set(key, text); else failed.add(key);
      guard('refresh', refresh);
    }));
  }
}

function refresh(): void {
  const now = Date.now();
  live = sessions.filter((s) => !isStale(s, now, alive));
  top = pickMostUrgent(live, now, seen);
  const eff = top ? effectiveState(top, now, seen) : 'ready';
  const view = buildView(top, eff, now, live.length, top && eff === 'done' ? doneText(top) : null);
  const frame: PetFrame = { ...view, theme: settings.theme, usage: usageBars(usage, now) };
  win?.webContents.send('view', frame);
  ensureSummaries();
}

function jump(s: SessionRecord): void {
  void jumpTo(s.pidChain, s.claudePid).catch(() => false).then((ok) => {
    if (ok) seen[s.sessionId] = Date.now();
    guard('refresh', refresh);
  });
}

function hideForHour(): void {
  win?.hide();
  hide.start(() => guard('unhide', () => win?.showInactive()));
}

// Shows the pet now, and cancels a pending "Hide for 1 hour" so its timer cannot fire later.
function showNow(): void {
  hide.clear();
  win?.showInactive();
}

function readUsage(): void {
  try { usage = parseUsage(JSON.parse(readFileSync(usageFile(), 'utf8'))); } catch { usage = null; }
}

function closeMenu(): void {
  const m = menuWin;
  menuWin = null;
  if (m && !m.isDestroyed()) m.close();
}

function showMenu(): void {
  if (!win) return;
  closeMenu();
  const now = Date.now();
  const model = buildMenuModel(live, (s) => effectiveState(s, now, seen), top?.sessionId ?? null, settings.summaries, settings.theme);
  const size = { width: MENU_W + 2 * 12, height: menuHeight(model.sessions.length) };
  const cursor = screen.getCursorScreenPoint();
  const pos = menuPosition(cursor, size, screen.getDisplayNearestPoint(cursor).workArea);
  const m = new BrowserWindow({
    ...size, ...pos,
    transparent: true, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false, show: false, backgroundColor: '#00000000',
    webPreferences: { preload: join(__dirname, 'menu-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  menuWin = m;
  m.webContents.on('will-navigate', (e) => e.preventDefault());
  m.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  m.setAlwaysOnTop(true, 'pop-up-menu');
  m.on('blur', () => { if (menuWin === m) closeMenu(); });
  m.on('closed', () => { if (menuWin === m) menuWin = null; });
  m.webContents.once('did-finish-load', () => {
    if (m.isDestroyed()) return;
    m.webContents.send('menu-model', model);
    m.show();
    m.focus();
  });
  m.loadFile(join(__dirname, 'menu.html')).catch(() => { /* closed mid-load */ });
}

// Menu messages count only when they come from the open menu window itself.
function onMenu(channel: string, fn: (arg: unknown) => void): void {
  ipcMain.on(channel, (e: IpcMainEvent, arg: unknown) => guard(channel, () => {
    if (!menuWin || menuWin.isDestroyed() || e.sender !== menuWin.webContents) return;
    closeMenu();
    fn(arg);
  }));
}

// Moves the pet and sets its size again: on a scaled display each plain setPosition() rounds the window up a
// little, so it would keep growing during a drag.
function movePet(x: number, y: number): void {
  win?.setBounds({ x, y, ...WINDOW_SIZE });
}

// The card's rect in window coordinates, as last reported by the renderer. PET_RECT until the first valid report.
let petCard: Rect = PET_RECT;

const NO_POINT = { x: NaN, y: NaN };
const drag = new DragController({
  cursor: () => screen.getCursorScreenPoint(),
  position: () => {
    if (!win) return NO_POINT;
    const [x, y] = win.getPosition();
    return { x, y };
  },
  move: (x, y) => { if (isFinitePoint({ x, y })) movePet(x, y); },
  saved: (p) => savePetPosition(p),
  workArea: (at) => screen.getDisplayNearestPoint(at).workArea,
  card: () => petCard,
});

// Saves a window position as the card's anchor, so the pet keeps its place when the window size changes.
function savePetPosition(p: { x: number; y: number }): void {
  const a = anchorOf(p);
  settings.x = a.x;
  settings.y = a.y;
  persist();
}

// After the card changes size (for example a longer text at the right edge), pulls the pet back inside its
// work area and saves once. A drag is in progress: it clamps with the new rect on its next move.
function reclampPet(): void {
  if (!win || win.isDestroyed() || drag.active) return;
  const [x, y] = win.getPosition();
  const at = { x: x + petCard.x + petCard.width / 2, y: y + petCard.y + petCard.height / 2 };
  const next = reclampForCard({ x, y }, screen.getDisplayNearestPoint(at).workArea, petCard);
  if (!next) return;
  movePet(next.x, next.y);
  savePetPosition(next);
}

// Forces a fresh frame. A see-through, always-on-top window on Windows can stop painting (after sleep,
// a lock or a monitor change) while the process stays healthy, leaving an invisible pet.
function repaint(): void {
  if (!win || win.isDestroyed()) return;
  win.webContents.invalidate();
  win.setAlwaysOnTop(true, 'screen-saver');
}

function checkPaint(): void {
  if (!win || win.isDestroyed()) return;
  const action = paint.check(Date.now(), win.isVisible() && !hide.pending && !screenLocked);
  if (action === 'none') return;
  log.write(`stopped drawing: ${action}`);
  if (action === 'repaint') repaint(); else win.webContents.reload();
}

function watchPaint(): void {
  powerMonitor.on('lock-screen', () => guard('lock', () => { screenLocked = true; }));
  powerMonitor.on('unlock-screen', () => guard('unlock', () => { screenLocked = false; repaint(); }));
  powerMonitor.on('resume', () => guard('resume', () => { screenLocked = false; repaint(); }));
  screen.on('display-metrics-changed', () => guard('display change', repaint));
  screen.on('display-added', () => guard('display change', repaint));
  screen.on('display-removed', () => guard('display change', repaint));
  setInterval(() => guard('paint watchdog', checkPaint), 2000);
}

// Windows can leave the pet behind normal windows although it is still flagged always-on-top, so it looks
// closed. Checks for that and lifts it back. Skipped while the menu is open, so the pet can't cover it.
async function watchOnTop(): Promise<void> {
  if (process.platform !== 'win32') return;
  const { handleOf, windowsZOrder } = await import('./ontop-windows');
  setInterval(() => guard('on-top check', () => {
    if (!win || win.isDestroyed() || !win.isVisible() || screenLocked || menuWin) return;
    if (!isBuried(handleOf(win.getNativeWindowHandle()), windowsZOrder)) return;
    log.write('covered by a normal window: lifted back');
    repaint();
  }), 2000);
}

function createWindow(): void {
  const displays = screen.getAllDisplays().map((d) => d.workArea);
  const pos = placeWindow(savedPosition(settings), displays, screen.getPrimaryDisplay().workArea);
  win = new BrowserWindow({
    ...WINDOW_SIZE, ...pos,
    transparent: true, frame: false, resizable: false, movable: true, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false, focusable: false, show: false, backgroundColor: '#00000000',
    webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });
  // No blur handler: the window is focusable:false, so it never gets focus and never fires 'blur'.
  // A drag ends on drag-end (mouseup, or a move with the button already up), not on blur.
  win.on('closed', () => { win = null; });
  win.once('ready-to-show', () => { win?.showInactive(); guard('refresh', refresh); });
  win.loadFile(join(__dirname, 'index.html')).catch(() => { /* closed mid-load */ });
}

// Pet messages count only when they come from the pet window itself.
function onPet(channel: string, fn: (arg: unknown) => void): void {
  ipcMain.on(channel, (e: IpcMainEvent, arg: unknown) => guard(channel, () => {
    if (!win || win.isDestroyed() || e.sender !== win.webContents) return;
    fn(arg);
  }));
}

function registerIpc(): void {
  onPet('interactive', (on) => {
    if (!isInteractiveArg(on)) return;
    win?.setIgnoreMouseEvents(!on, { forward: true });
  });
  onPet('drag-start', () => drag.start());
  onPet('drag-move', () => drag.move());
  onPet('drag-end', () => drag.end());
  onPet('card-rect', (arg) => {
    const r = validCardRect(arg);
    if (!r) return;
    const changed = r.x !== petCard.x || r.y !== petCard.y || r.width !== petCard.width || r.height !== petCard.height;
    petCard = r;
    if (changed) reclampPet();
  });
  onPet('alive', () => paint.beat(Date.now()));
  onPet('click', () => { if (top) jump(top); });
  onPet('menu', () => showMenu());
  onMenu('menu-jump', (id) => { const s = validSessionId(id, live); if (s) jump(s); });
  onMenu('menu-summaries', () => { settings.summaries = !settings.summaries; persist(); refresh(); });
  onMenu('menu-theme', (t) => { if (!isTheme(t)) return; settings.theme = t; persist(); refresh(); });
  onMenu('menu-hide', () => hideForHour());
  onMenu('menu-quit', () => app.quit());
  ipcMain.on('menu-close', (e) => guard('menu-close', () => { if (menuWin && e.sender === menuWin.webContents) closeMenu(); }));
}

// Chromium's native occlusion check can wrongly decide a see-through always-on-top window is covered
// and stop painting it. The pet is never meant to be treated as covered.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => guard('second-instance', showNow));
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => guard('remove pid file', () => {
    log.write('quit');
    rmSync(pidFile(), { force: true });
  }));
  void app.whenReady().then(() => {
    if (process.platform === 'darwin') app.dock?.hide();
    mkdirSync(petDir(), { recursive: true });
    writeFileSync(pidFile(), String(process.pid));
    log.write(`started, pid ${process.pid}`);
    const prune = (): void => guard('cleanup', () => pruneOldFiles(petDir(), Date.now()));
    prune();
    setInterval(prune, 24 * 60 * 60_000);
    settings = loadSettings(settingsFile(), nativeTheme.shouldUseDarkColors ? 'dark' : 'light');
    if (!existsSync(settingsFile())) persist();
    readUsage();
    summaries = new SummaryCache(summariesFile());
    registerIpc();
    createWindow();
    watchPaint();
    void watchOnTop().catch((e) => console.error('[claude-pet] on-top check unavailable:', (e as Error)?.message ?? e));
    new SessionWatcher(sessionsDir(), (list) => {
      guard('session update', () => { sessions = list; refresh(); });
    }).start();
    setInterval(() => guard('refresh', refresh), 1000);
    setInterval(() => guard('usage', readUsage), 5000);
  }).catch((e) => console.error('[claude-pet] startup failed:', (e as Error)?.message ?? e));
}
