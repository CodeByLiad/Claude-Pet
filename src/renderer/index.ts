import { render } from './mascot';
import { dragOnLeave, dragOnMove, type PointerState } from './pointer';
import { inside, pillGeometry, shouldShowBadge, wrapText, PET_BOX as PET, PILL_PAD_X, PILL_PAD_Y, WINDOW_H as H, WINDOW_W as W, type Box } from './layout';
import { ACCENT, PALETTES, type Palette } from '../shared/theme';
import type { PetFrame, PetState } from '../shared/types';

const STRIP: Box = { x: 0, y: H - 60, w: W, h: 60 };  // the mascot row, bottom of the window
const FONT = '"Segoe UI", -apple-system, "SF Pro Text", system-ui, sans-serif';
const PROJECT_FONT = `500 11px ${FONT}`;
const TITLE_FONT = `600 15px ${FONT}`;
const DETAIL_FONT = `400 13px ${FONT}`;
const BAR_FONT = `400 11px ${FONT}`;
const BUBBLE_FONT = `400 13px ${FONT}`;
const BAR_LABEL_W = 36;
const BAR_W = 110;
const CLAY = ACCENT;

const MOOD: Record<PetState, 'idle' | 'working' | 'waiting' | 'done'> = { ready: 'idle', working: 'working', waiting: 'waiting', done: 'done' };

const canvas = document.getElementById('pet') as HTMLCanvasElement;
const c = canvas.getContext('2d')!;
let view: PetFrame = { mood: 'ready', title: 'Ready', detail: 'Waiting for your prompt', full: 'Ready · Waiting for your prompt', since: Date.now(), sessionCount: 0, project: '', theme: 'dark', usage: [] };
let hovered = false;
let interactive = false;
let textBox: Box = { x: 0, y: 0, w: 0, h: 0 };   // the pill
let bubbleBox: Box | null = null;

function pal(): Palette { return PALETTES[view.theme] ?? PALETTES.dark; }

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
}

function fitText(text: string, maxW: number): string {
  if (c.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length && c.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

// A solid, fully opaque rounded box with a 1px border and a soft shadow.
function drawPill(box: Box): void {
  const p = pal();
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.28)';
  c.shadowBlur = 12;
  c.shadowOffsetY = 3;
  c.fillStyle = p.bg;
  c.beginPath();
  c.roundRect(box.x, box.y, box.w, box.h, 10);
  c.fill();
  c.restore();
  c.save();
  c.strokeStyle = p.border;
  c.lineWidth = 1;
  c.beginPath();
  c.roundRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1, 10);
  c.stroke();
  c.restore();
}

function drawBar(x: number, y: number, w: number, b: PetFrame['usage'][number]): void {
  const p = pal();
  c.font = BAR_FONT;
  c.textBaseline = 'middle';
  c.fillStyle = p.muted;
  c.fillText(b.label, x, y + 8);
  const bx = x + BAR_LABEL_W;
  c.fillStyle = p.border;
  c.beginPath();
  c.roundRect(bx, y + 6, BAR_W, 4, 2);
  c.fill();
  if (b.fraction > 0) {
    c.fillStyle = b.color;
    c.beginPath();
    c.roundRect(bx, y + 6, Math.max(4, BAR_W * b.fraction), 4, 2);
    c.fill();
  }
  c.fillStyle = p.text;
  c.fillText(fitText(b.text, x + w - (bx + BAR_W + 10)), bx + BAR_W + 10, y + 8.5);
}

function drawStatus(t: number): void {
  const p = pal();
  c.save();
  c.textBaseline = 'middle';
  const dots = view.mood === 'working' ? '.'.repeat(Math.floor(t * 2.5) % 4) : '';
  const hasProject = view.project !== '';
  c.font = TITLE_FONT;
  const titleW = c.measureText(view.mood === 'working' ? `${view.title}...` : view.title).width;
  c.font = DETAIL_FONT;
  const maxContent = pillGeometry(1e6, hasProject).w - 2 * PILL_PAD_X;
  const detail = fitText(view.detail, maxContent - titleW - 10);
  const detailW = c.measureText(detail).width;
  if (hasProject) { c.font = PROJECT_FONT; }
  const projW = hasProject ? c.measureText(fitText(view.project, maxContent)).width : 0;
  const box = pillGeometry(Math.max(titleW + 10 + detailW, projW), hasProject);
  drawPill(box);
  textBox = box;
  const x = box.x + PILL_PAD_X;
  let y = box.y + PILL_PAD_Y;
  if (hasProject) {
    c.font = PROJECT_FONT;
    c.fillStyle = p.muted;
    c.fillText(fitText(view.project, maxContent), x, y + 7.5);
    y += 15;
  }
  c.font = TITLE_FONT;
  c.fillStyle = p.text;
  c.fillText(view.title + dots, x, y + 11);
  c.font = DETAIL_FONT;
  c.fillStyle = p.muted;
  c.fillText(detail, x + titleW + 10, y + 11.5);
  y += 22 + 4;
  const innerW = box.w - 2 * PILL_PAD_X;
  view.usage.slice(0, 2).forEach((b, i) => drawBar(x, y + i * 17, innerW, b));
  c.restore();
}

function drawBadge(): void {
  if (!shouldShowBadge(view.sessionCount, hovered)) return;
  const x = 80;
  const y = STRIP.y + 6;
  c.save();
  c.fillStyle = CLAY;
  c.beginPath();
  c.arc(x, y, 9, 0, Math.PI * 2);
  c.fill();
  c.font = `700 11px ${FONT}`;
  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(view.sessionCount), x, y + 0.5);
  c.restore();
}

function drawBubble(): void {
  bubbleBox = null;
  if (!hovered || !view.full) return;
  c.save();
  c.font = BUBBLE_FONT;
  const lines = wrapText((s) => c.measureText(s).width, view.full, 380, 5);
  const lineH = 18;
  const w = Math.max(...lines.map((l) => c.measureText(l).width)) + 2 * PILL_PAD_X;
  const h = lines.length * lineH + 2 * PILL_PAD_Y;
  const box: Box = { x: 8, y: textBox.y - 8 - h, w, h };
  drawPill(box);
  c.fillStyle = pal().text;
  c.textBaseline = 'top';
  lines.forEach((l, i) => c.fillText(l, box.x + PILL_PAD_X, box.y + PILL_PAD_Y + i * lineH));
  bubbleBox = box;
  c.restore();
}

function frame(): void {
  const dpr = window.devicePixelRatio || 1;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  const t = Math.max(0, (Date.now() - view.since) / 1000);
  render(c, STRIP, { mood: MOOD[view.mood], t }, false);
  drawStatus(t);
  drawBadge();
  drawBubble();
  requestAnimationFrame(frame);
}

function overContent(x: number, y: number): boolean {
  return inside(x, y, PET) || inside(x, y, textBox) || (bubbleBox !== null && inside(x, y, bubbleBox));
}

// Pointer: the window ignores the mouse (clicks pass through) except over the mascot, text or bubble.
let ptr: PointerState = { down: false, dragging: false };
let startX = 0;
let startY = 0;

window.addEventListener('mousemove', (e) => {
  const moved = Math.hypot(e.screenX - startX, e.screenY - startY) > 4;
  const r = dragOnMove(ptr, e.buttons, moved);
  ptr = r.state;
  for (const ev of r.events) {
    if (ev === 'start') window.pet.dragStart();
    else if (ev === 'move') window.pet.dragMove();
    else window.pet.dragEnd();
  }
  const over = overContent(e.clientX, e.clientY);
  hovered = over || ptr.dragging;
  if (!ptr.down && over !== interactive) {
    interactive = over;
    window.pet.setInteractive(over);
  }
});
window.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  ptr = { down: true, dragging: false };
  startX = e.screenX;
  startY = e.screenY;
});
window.addEventListener('mouseup', (e) => {
  if (e.button !== 0 || !ptr.down) return;
  const wasDragging = ptr.dragging;
  ptr = { down: false, dragging: false };
  if (wasDragging) { window.pet.dragEnd(); return; }
  if (inside(e.clientX, e.clientY, PET) || inside(e.clientX, e.clientY, textBox)) window.pet.click();
});
window.addEventListener('mouseleave', (e) => {
  const r = dragOnLeave(ptr, e.buttons);
  ptr = r.state;
  if (r.events.includes('end')) window.pet.dragEnd();
  if (ptr.down) return;
  hovered = false;
  if (interactive) { interactive = false; window.pet.setInteractive(false); }
});
window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.pet.menu();
});

window.pet.onView((v) => { view = v; });
window.addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);

// Keep receiving move and up events when the button is released outside the window.
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
});
