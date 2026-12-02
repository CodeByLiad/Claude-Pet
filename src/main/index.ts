import { app, BrowserWindow, ipcMain, Menu, screen, type MenuItemConstructorOptions } from 'electron';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { petDir, pidFile, sessionsDir, settingsFile, summariesFile } from '../shared/paths';
import { buildView, sessionLabel } from '../shared/status';
import type { SessionRecord } from '../shared/types';
import { effectiveState, isStale, pickMostUrgent, type SeenMap } from '../shared/urgency';
import { DragController } from './drag';
import { HideTimer } from './hide';
import { isFinitePoint, isInteractiveArg, savedPosition } from './guards';
import { jumpTo } from './jump';
import { SessionWatcher } from './sessions';
import { WINDOW_SIZE, loadSettings, placeWindow, saveSettings, type PetSettings } from './settings';
import { SummaryCache, summaryKey } from './summary/cache';
import { SingleFlight } from './summary/flight';
import { ReadRetries } from './summary/retries';
import { runSummary } from './summary/run';
import { buildSummaryPrompt, firstLine, parseLastTurn } from './summary/transcript';

let win: BrowserWindow | null = null;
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
  win?.webContents.send('view', view);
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

function showMenu(): void {
  if (!win) return;
  const now = Date.now();
  const items: MenuItemConstructorOptions[] = live.length
    ? live.map((s) => ({ label: sessionLabel(s, effectiveState(s, now, seen)), click: () => jump(s) }))
    : [{ label: 'No Claude Code sessions', enabled: false }];
  items.push(
    { type: 'separator' },
    {
      label: 'AI summaries', type: 'checkbox', checked: settings.summaries,
      click: () => { settings.summaries = !settings.summaries; persist(); guard('refresh', refresh); },
    },
    { label: 'Hide for 1 hour', click: () => guard('hide', hideForHour) },
    { label: 'Quit Claude Pet', click: () => guard('quit', () => app.quit()) },
  );
  Menu.buildFromTemplate(items).popup({ window: win });
}

const NO_POINT = { x: NaN, y: NaN };
const drag = new DragController({
  cursor: () => screen.getCursorScreenPoint(),
  position: () => {
    if (!win) return NO_POINT;
    const [x, y] = win.getPosition();
    return { x, y };
  },
  move: (x, y) => { if (isFinitePoint({ x, y })) win?.setPosition(x, y); },
  saved: (p) => { settings.x = p.x; settings.y = p.y; persist(); },
});

function createWindow(): void {
  const displays = screen.getAllDisplays().map((d) => d.workArea);
  const pos = placeWindow(savedPosition(settings), displays, screen.getPrimaryDisplay().workArea);
  win = new BrowserWindow({
    ...WINDOW_SIZE, ...pos,
    transparent: true, frame: false, resizable: false, movable: true, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false, focusable: false, show: false, backgroundColor: '#00000000',
    webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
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
  void win.loadFile(join(__dirname, 'index.html'));
}

function registerIpc(): void {
  ipcMain.on('interactive', (_e, on: unknown) => guard('interactive', () => {
    if (!isInteractiveArg(on)) return;
    win?.setIgnoreMouseEvents(!on, { forward: true });
  }));
  ipcMain.on('drag-start', () => guard('drag-start', () => drag.start()));
  ipcMain.on('drag-move', () => guard('drag-move', () => drag.move()));
  ipcMain.on('drag-end', () => guard('drag-end', () => drag.end()));
  ipcMain.on('click', () => guard('click', () => { if (top) jump(top); }));
  ipcMain.on('menu', () => guard('menu', showMenu));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => guard('second-instance', showNow));
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => guard('remove pid file', () => rmSync(pidFile(), { force: true })));
  void app.whenReady().then(() => {
    if (process.platform === 'darwin') app.dock?.hide();
    mkdirSync(petDir(), { recursive: true });
    writeFileSync(pidFile(), String(process.pid));
    settings = loadSettings(settingsFile());
    summaries = new SummaryCache(summariesFile());
    registerIpc();
    createWindow();
    new SessionWatcher(sessionsDir(), (list) => {
      guard('session update', () => { sessions = list; refresh(); });
    }).start();
    setInterval(() => guard('refresh', refresh), 1000);
  }).catch((e) => console.error('[claude-pet] startup failed:', (e as Error)?.message ?? e));
}
