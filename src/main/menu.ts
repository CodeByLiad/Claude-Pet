import type { MenuModel } from '../shared/menu';
import type { Theme } from '../shared/theme';
import type { PetState, SessionRecord } from '../shared/types';
import type { Point } from './guards';
import type { Rect } from './settings';

// Geometry shared with src/menu/index.html (row heights are fixed there to match).
export const MENU_W = 300;
export const MENU_MARGIN = 12;
export const ROW_H = 28;
const PAD = 6;
const BORDER = 1;
const SEP_H = 9;
const FIXED_ROWS = 4; // AI summaries, Theme, Hide, Quit
const SEPARATORS = 2;
export const MAX_MENU_SESSIONS = 8;

export function menuHeight(sessionCount: number): number {
  const rows = Math.max(1, Math.min(sessionCount, MAX_MENU_SESSIONS));
  return (PAD + BORDER) * 2 + (rows + FIXED_ROWS) * ROW_H + SEPARATORS * SEP_H + MENU_MARGIN * 2;
}

// Puts the panel's corner at the cursor, flips it to the other side of the cursor when it would
// overflow, then clamps so the whole window stays inside the work area.
export function menuPosition(cursor: Point, size: { width: number; height: number }, wa: Rect): Point {
  let x = cursor.x - MENU_MARGIN;
  let y = cursor.y - MENU_MARGIN;
  if (x + size.width > wa.x + wa.width) x = cursor.x - size.width + MENU_MARGIN;
  if (y + size.height > wa.y + wa.height) y = cursor.y - size.height + MENU_MARGIN;
  x = Math.max(wa.x, Math.min(x, wa.x + wa.width - size.width));
  y = Math.max(wa.y, Math.min(y, wa.y + wa.height - size.height));
  return { x, y };
}

export function buildMenuModel(
  live: SessionRecord[], stateOf: (s: SessionRecord) => PetState, activeId: string | null, summaries: boolean, theme: Theme,
): MenuModel {
  return {
    theme, summaries,
    sessions: live.slice(0, MAX_MENU_SESSIONS).map((s) => ({
      id: s.sessionId, project: s.project || 'Session', branch: s.branch, state: stateOf(s), active: s.sessionId === activeId,
    })),
  };
}

// An id from the menu window must match a live session exactly. Anything else gives null.
export function validSessionId(id: unknown, live: SessionRecord[]): SessionRecord | null {
  if (typeof id !== 'string') return null;
  return live.find((s) => s.sessionId === id) ?? null;
}
