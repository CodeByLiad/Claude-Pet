import { renderFixed } from './mascot';
import { dragOnLeave, dragOnMove, type PointerState } from './pointer';
import { inside, cardGeometry, sameBox, shouldShowBadge, wrapText, CARD_PAD_X, CARD_PAD_Y, MASCOT_OX, MASCOT_SCALE, WINDOW_H as H, WINDOW_W as W, type Box } from './layout';
import { fitToWidth } from '../shared/text';
import { ACCENT, PALETTES, type Palette } from '../shared/theme';
import type { PetFrame, PetState } from '../shared/types';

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
let view: PetFrame = { mood: 'ready', title: 'Ready', detail: 'Waiting for your prompt', full: 'Ready \u00b7 Waiting for your prompt', since: Date.now(), sessionCount: 0, project: '', theme: 'dark', usage: [] };
let hovered = false;
let interactive = false;
let cardBox: Box = cardGeometry(0, false).card;   // the whole card (mascot and text)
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
  return fitToWidth((t) => c.measureText(t).width, text, maxW);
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

// Tells main the card's real rect, but only when it changes (not every frame). Main clamps drags to it.
let reportedCard: Box | null = null;
function reportCard(b: Box): void {
  if (reportedCard && sameBox(reportedCard, b)) return;
  reportedCard = b;
  window.pet.cardRect({ x: b.x, y: b.y, w: b.w, h: b.h });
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
  const maxContent = cardGeometry(1e6, hasProject).textMaxW;
  const detail = fitText(view.detail, maxContent - titleW - 10);
  const detailW = c.measureText(detail).width;
  c.font = PROJECT_FONT;
  const project = hasProject ? fitText(view.project, maxContent) : '';
  const projW = hasProject ? c.measureText(project).width : 0;
  const g = cardGeometry(Math.max(titleW + 10 + detailW, projW), hasProject);
  drawPill(g.card);
  cardBox = g.card;
  reportCard(g.card);
  renderFixed(c, g.mascot, { mood: MOOD[view.mood], t }, MASCOT_SCALE, MASCOT_OX,
    { x: g.card.x + 1, y: 0, w: g.card.w - 2, h: g.card.y + g.card.h - 1 });
  const x = g.textX;
  let y = g.textY;
  if (hasProject) {
    c.font = PROJECT_FONT;
    c.fillStyle = p.muted;
    c.fillText(project, x, y + 7.5);
    y += 15;
  }
  c.font = TITLE_FONT;
  c.fillStyle = p.text;
  c.fillText(view.title + dots, x, y + 11);
  c.font = DETAIL_FONT;
  c.fillStyle = p.muted;
  c.fillText(detail, x + titleW + 10, y + 11.5);
  y += 22 + 4;
  view.usage.slice(0, 2).forEach((b, i) => drawBar(x, y + i * 17, g.textMaxW, b));
  c.restore();
}

function drawBadge(): void {
  if (!shouldShowBadge(view.sessionCount, hovered)) return;
  const x = cardBox.x + 8;
  const y = cardBox.y + 8;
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
  const w = Math.max(...lines.map((l) => c.measureText(l).width)) + 2 * CARD_PAD_X;
  const h = lines.length * lineH + 2 * CARD_PAD_Y;
  const box: Box = { x: 8, y: cardBox.y - 8 - h, w, h };
  drawPill(box);
  c.fillStyle = pal().text;
  c.textBaseline = 'top';
  lines.forEach((l, i) => c.fillText(l, box.x + CARD_PAD_X, box.y + CARD_PAD_Y + i * lineH));
  bubbleBox = box;
  c.restore();
}

function frame(): void {
  const dpr = window.devicePixelRatio || 1;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  const t = Math.max(0, (Date.now() - view.since) / 1000);
  drawStatus(t);
  drawBadge();
  drawBubble();
  heartbeat();
  requestAnimationFrame(frame);
}

// Tell main, at most once a second, that frames are still being drawn.
let lastBeat = 0;
function heartbeat(): void {
  const now = Date.now();
  if (now - lastBeat < 1000) return;
  lastBeat = now;
  window.pet.alive();
}

function overContent(x: number, y: number): boolean {
  return inside(x, y, cardBox) || (bubbleBox !== null && inside(x, y, bubbleBox));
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
  if (inside(e.clientX, e.clientY, cardBox)) window.pet.click();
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
