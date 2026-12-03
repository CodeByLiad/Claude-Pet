import { WINDOW_SIZE, type PetSettings, type Rect } from './settings';

export interface Point { x: number; y: number }

// The renderer reports its card as { x, y, w, h } in window coordinates. Only a finite rect with a positive
// size that lies fully inside the window is accepted; anything else is ignored (the last valid rect stays).
export function validCardRect(v: unknown): Rect | null {
  if (!v || typeof v !== 'object') return null;
  const { x, y, w, h } = v as Record<string, unknown>;
  if (![x, y, w, h].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const [cx, cy, cw, ch] = [x as number, y as number, w as number, h as number];
  if (cw <= 0 || ch <= 0) return null;
  if (cx < 0 || cy < 0 || cx + cw > WINDOW_SIZE.width || cy + ch > WINDOW_SIZE.height) return null;
  return { x: cx, y: cy, width: cw, height: ch };
}

// A partial pair (x set, y missing or the reverse) is not a saved position, so the default placement applies.
export function savedPosition(s: PetSettings): Point | null {
  return s.x !== null && s.y !== null ? { x: s.x, y: s.y } : null;
}

// The renderer sends a raw IPC argument. Only a real boolean is accepted.
export function isInteractiveArg(v: unknown): v is boolean {
  return typeof v === 'boolean';
}

export function isFinitePoint(p: unknown): p is Point {
  if (!p || typeof p !== 'object') return false;
  const { x, y } = p as Record<string, unknown>;
  return typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y);
}
