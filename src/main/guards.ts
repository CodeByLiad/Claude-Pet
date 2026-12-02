import type { PetSettings } from './settings';

export interface Point { x: number; y: number }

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
