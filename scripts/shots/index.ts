// Screenshot generator: `npm run shots`. Runs the real renderer and menu pages in hidden Electron windows,
// feeds them demo data over the same 'view' and 'menu-model' channels, and writes PNGs and a GIF to docs/images.
// Demo data only: nothing here reads ~/.claude or any real session.
import { app, BrowserWindow, ipcMain, type NativeImage } from 'electron';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { usageBars } from '../../src/shared/usagebars';
import type { MenuModel } from '../../src/shared/menu';
import type { Theme } from '../../src/shared/theme';
import type { PetFrame, PetState } from '../../src/shared/types';
import type { Usage } from '../../src/shared/usage';
import { menuHeight, MENU_W } from '../../src/main/menu';

const OUT = resolve(process.cwd(), 'docs/images');
const DIST = resolve(process.cwd(), 'dist');
const BG: Record<Theme, string> = { dark: '#1b1b1b', light: '#ececec' };
const WIN_W = 560;
const WIN_H = 260;
const MARGIN = 14;
const SCALE = 2;

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// A separate userData dir keeps this run clear of a running pet and its single-instance lock
// (this script never asks for the lock).
app.setPath('userData', join(tmpdir(), 'claude-pet-shots'));
app.disableHardwareAcceleration();
// Never show Electron's error dialog: log and quit.
process.on('uncaughtException', (e) => { console.error('[shots]', e); app.exit(1); });
process.on('unhandledRejection', (e) => { console.error('[shots]', e); app.exit(1); });
app.on('window-all-closed', () => { /* stay alive between shots */ });

interface Rect { x: number; y: number; width: number; height: number }

function usage(fiveLeft: number, weekLeft: number): Usage {
  const now = Date.now();
  return {
    fiveHour: { usedPercentage: 100 - fiveLeft, resetsAt: now + (3 * 60 + 12) * 60_000 },
    sevenDay: { usedPercentage: 100 - weekLeft, resetsAt: now + (4 * 24 + 6) * 3_600_000 },
    updated: now,
  };
}

const MOODS: Record<PetState, { title: string; detail: string }> = {
  ready: { title: 'Ready', detail: 'Waiting for your prompt' },
  working: { title: 'Forging', detail: 'Editing main.ts · 2m 14s' },
  waiting: { title: 'Needs you', detail: 'Allow Bash: git push?' },
  done: { title: 'Done', detail: 'Fixed login bug and added 3 tests' },
};
// Seconds into each mood's animation at which the pose reads clearly.
const POSE_T: Record<PetState, number> = { ready: 1.2, working: 0.6, waiting: 1.0, done: 1.1 };

function frameFor(mood: PetState, theme: Theme, u: Usage, sessionCount = 1): PetFrame {
  const m = MOODS[mood];
  return {
    mood, title: m.title, detail: m.detail, full: `${m.title} · ${m.detail}\nmy-app · main`,
    since: 0, sessionCount, project: 'my-app · main', theme, usage: usageBars(u, Date.now()),
  };
}

async function openPet(theme: Theme): Promise<{ win: BrowserWindow; card: () => Rect }> {
  let card: Rect = { x: 0, y: 0, width: 0, height: 0 };
  const win = new BrowserWindow({
    width: WIN_W * SCALE, height: WIN_H * SCALE, useContentSize: true, show: false, frame: false,
    backgroundColor: BG[theme], paintWhenInitiallyHidden: true,
    webPreferences: { preload: join(DIST, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, zoomFactor: SCALE },
  });
  const wcId = win.webContents.id;
  const onCard = (e: Electron.IpcMainEvent, r: { x: number; y: number; w: number; h: number }): void => {
    if (win.isDestroyed() || e.sender.id !== wcId) return;
    card = { x: r.x, y: r.y, width: r.w, height: r.h };
  };
  ipcMain.on('card-rect', onCard);
  win.on('closed', () => ipcMain.removeListener('card-rect', onCard));
  await win.loadFile(join(DIST, 'index.html'));
  // Fake clock: the mascot's time is (Date.now() - view.since), so a fixed clock gives a fixed pose.
  await win.webContents.executeJavaScript('window.__clock = 0; Date.now = () => window.__clock; 0');
  return { win, card: () => card };
}

async function setClock(win: BrowserWindow, seconds: number): Promise<void> {
  await win.webContents.executeJavaScript(`window.__clock = ${Math.round(seconds * 1000)}; 0`);
}

async function grab(win: BrowserWindow, r: Rect): Promise<NativeImage> {
  return win.webContents.capturePage({ x: Math.round(r.x * SCALE), y: Math.round(r.y * SCALE), width: Math.round(r.width * SCALE), height: Math.round(r.height * SCALE) });
}

function cropAroundCard(card: Rect, top = card.y): Rect {
  const x = Math.max(0, card.x - MARGIN);
  const y = Math.max(0, top - MARGIN);
  return { x, y, width: Math.min(WIN_W, card.x + card.width + MARGIN) - x, height: Math.min(WIN_H, card.y + card.height + MARGIN) - y };
}

function save(name: string, img: NativeImage): void {
  const buf = img.toPNG();
  writeFileSync(join(OUT, name), buf);
  console.log(`${name} ${(buf.length / 1024).toFixed(0)} KB`);
}

async function petShot(name: string, mood: PetState, theme: Theme, u: Usage): Promise<void> {
  const { win, card } = await openPet(theme);
  win.webContents.send('view', frameFor(mood, theme, u));
  await setClock(win, POSE_T[mood]);
  await wait(400);
  await grab(win, cropAroundCard(card())); // a capture forces a paint; take the next one
  await wait(200);
  save(name, await grab(win, cropAroundCard(card())));
  win.destroy();
  await wait(200);
}

async function hoverShot(): Promise<void> {
  const { win, card } = await openPet('dark');
  win.webContents.send('view', frameFor('working', 'dark', usage(62, 40), 2));
  await setClock(win, POSE_T.working);
  await wait(300);
  const c = card();
  const move = `window.dispatchEvent(new MouseEvent('mousemove', { clientX: ${Math.round(c.x + 150)}, clientY: ${Math.round(c.y + 40)}, buttons: 0 })); 0`;
  for (let i = 0; i < 5; i++) { await win.webContents.executeJavaScript(move); await wait(100); }
  await grab(win, c); // a capture forces a paint of the hovered state
  await wait(200);
  // The bubble sits above the card; crop a fixed band above it.
  save('hover.png', await grab(win, cropAroundCard(c, c.y - 70)));
  win.destroy();
  await wait(200);
}

async function menuShot(name: string, theme: Theme): Promise<void> {
  const model: MenuModel = {
    theme, summaries: true,
    sessions: [
      { id: 'demo-1', project: 'my-app', branch: 'main', state: 'working', active: true },
      { id: 'demo-2', project: 'docs-site', branch: 'main', state: 'waiting', active: false },
    ],
  };
  const w = MENU_W + 24;
  const h = menuHeight(model.sessions.length);
  const win = new BrowserWindow({
    width: w * SCALE, height: h * SCALE, useContentSize: true, show: false, frame: false, backgroundColor: BG[theme],
    paintWhenInitiallyHidden: true,
    webPreferences: { preload: join(DIST, 'menu-preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, zoomFactor: SCALE },
  });
  await win.loadFile(join(DIST, 'menu.html'));
  win.webContents.send('menu-model', model);
  await wait(400);
  save(name, await grab(win, { x: 0, y: 0, width: w, height: h }));
  win.destroy();
  await wait(200);
}

async function gif(): Promise<void> {
  const theme: Theme = 'dark';
  const { win, card } = await openPet(theme);
  const enc = GIFEncoder();
  const order: PetState[] = ['ready', 'working', 'waiting', 'done'];
  const fps = 10;
  const secondsPer = 2.4;
  const u = usage(62, 40);
  let rect: Rect | null = null;
  for (const mood of order) {
    win.webContents.send('view', frameFor(mood, theme, u));
    for (let i = 0; i < fps * secondsPer; i++) {
      await setClock(win, 0.2 + i / fps);
      await wait(60);
      rect ??= cropAroundCard(card());
      const img = await grab(win, rect);
      const half = img.resize({ width: Math.round(img.getSize().width / SCALE) });
      const { width, height } = half.getSize();
      const bgra = half.toBitmap();
      const rgba = new Uint8Array(bgra.length);
      for (let p = 0; p < bgra.length; p += 4) { rgba[p] = bgra[p + 2]; rgba[p + 1] = bgra[p + 1]; rgba[p + 2] = bgra[p]; rgba[p + 3] = 255; }
      const palette = quantize(rgba, 128);
      enc.writeFrame(applyPalette(rgba, palette), width, height, { palette, delay: 1000 / fps });
    }
  }
  enc.finish();
  const buf = Buffer.from(enc.bytes());
  writeFileSync(join(OUT, 'demo.gif'), buf);
  console.log(`demo.gif ${(buf.length / 1024).toFixed(0)} KB`);
  win.destroy();
  await wait(200);
}

void app.whenReady().then(async () => {
  mkdirSync(OUT, { recursive: true });
  const u = usage(62, 40);
  await petShot('ready-dark.png', 'ready', 'dark', u);
  await petShot('working-dark.png', 'working', 'dark', u);
  await petShot('needs-you-dark.png', 'waiting', 'dark', u);
  await petShot('done-dark.png', 'done', 'dark', u);
  await petShot('working-light.png', 'working', 'light', u);
  await petShot('done-light.png', 'done', 'light', u);
  await petShot('low-usage.png', 'working', 'dark', usage(55, 9));
  await menuShot('menu-dark.png', 'dark');
  await menuShot('menu-light.png', 'light');
  await hoverShot();
  await gif();
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
