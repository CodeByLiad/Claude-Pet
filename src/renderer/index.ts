import { render } from './mascot';
import { dragOnLeave, dragOnMove, type PointerState } from './pointer';
import { inside, shouldShowBadge, wrapText, PET_BOX as PET, WINDOW_H as H, WINDOW_W as W, type Box } from './layout';
import type { PetState, PetView } from '../shared/types';

const STRIP: Box = { x: 0, y: 110, w: W, h: 60 };     // the mascot row, bottom of the window
const S0 = STRIP.h / 110;                              // mascot units -> px (110 units visible)
const TEXT_X = 8 + 228 * S0 + 10;
const TEXT_Y = STRIP.y + STRIP.h / 2;
const FONT = '"Segoe UI", -apple-system, "SF Pro Text", system-ui, sans-serif';
const TITLE_FONT = `600 15px ${FONT}`;
const DETAIL_FONT = `400 13px ${FONT}`;
const BUBBLE_FONT = `400 13px ${FONT}`;
const CLAY = '#D97757';

const MOOD: Record<PetState, 'idle' | 'working' | 'waiting' | 'done'> = { ready: 'idle', working: 'working', waiting: 'waiting', done: 'done' };

const canvas = document.getElementById('pet') as HTMLCanvasElement;
const c = canvas.getContext('2d')!;
let view: PetView = { mood: 'ready', title: 'Ready', detail: 'Waiting for your prompt', full: 'Ready · Waiting for your prompt', since: Date.now(), sessionCount: 0 };
let hovered = false;
let interactive = false;
let textBox: Box = { x: TEXT_X, y: TEXT_Y - 12, w: 0, h: 24 };
let bubbleBox: Box | null = null;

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

function drawStatus(t: number): void {
  c.save();
  c.textBaseline = 'middle';
  c.shadowColor = 'rgba(0,0,0,0.85)';
  c.shadowBlur = 4;
  c.font = TITLE_FONT;
  c.fillStyle = '#ffffff';
  const dots = view.mood === 'working' ? '.'.repeat(Math.floor(t * 2.5) % 4) : '';
  const title = view.title + dots;
  c.fillText(title, TEXT_X, TEXT_Y);
  const titleW = view.mood === 'working' ? c.measureText(`${view.title}...`).width : c.measureText(title).width;
  const detailX = TEXT_X + titleW + 10;
  c.font = DETAIL_FONT;
  c.fillStyle = 'rgba(255,255,255,0.8)';
  const detail = fitText(view.detail, W - 8 - detailX);
  c.fillText(detail, detailX, TEXT_Y + 0.5);
  textBox = { x: TEXT_X, y: TEXT_Y - 12, w: detailX + c.measureText(detail).width - TEXT_X, h: 24 };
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
  const w = Math.max(...lines.map((l) => c.measureText(l).width)) + 20;
  const h = lines.length * lineH + 14;
  const box: Box = { x: 8, y: STRIP.y - 6 - h, w, h };
  c.fillStyle = 'rgba(24,24,24,0.94)';
  c.beginPath();
  c.roundRect(box.x, box.y, box.w, box.h, 8);
  c.fill();
  c.fillStyle = '#ffffff';
  c.textBaseline = 'top';
  lines.forEach((l, i) => c.fillText(l, box.x + 10, box.y + 7 + i * lineH));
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
