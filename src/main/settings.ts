import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { isTheme, type Theme } from '../shared/theme';

export interface PetSettings { x: number | null; y: number | null; summaries: boolean; theme: Theme }
export const DEFAULT_SETTINGS: PetSettings = { x: null, y: null, summaries: true, theme: 'dark' };

export interface Rect { x: number; y: number; width: number; height: number }
export const WINDOW_SIZE = { width: 560, height: 260 };
export const PET_RECT: Rect = { x: 4, y: 160, width: 404, height: 96 };

// Saved x/y is the card's bottom-left corner on screen (the anchor), not the window's corner, so
// resizing the window never moves the pet. Files without `anchor: 'card'` hold the old window corner,
// whose card (then the mascot) had its bottom-left at (0, 260) in the window.
const LEGACY_ANCHOR_DY = 260;
export const anchorOf = (win: { x: number; y: number }): { x: number; y: number } =>
  ({ x: win.x + PET_RECT.x, y: win.y + PET_RECT.y + PET_RECT.height });
export const windowAt = (a: { x: number; y: number }): { x: number; y: number } =>
  ({ x: a.x - PET_RECT.x, y: a.y - PET_RECT.y - PET_RECT.height });

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// `systemTheme` is the first-run default (from nativeTheme); a saved valid theme wins.
export function loadSettings(file: string, systemTheme: Theme = DEFAULT_SETTINGS.theme): PetSettings {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    const legacy = raw.anchor !== 'card';
    const x = num(raw.x);
    const y = num(raw.y);
    return { x, y: legacy && y !== null ? y + LEGACY_ANCHOR_DY : y, summaries: typeof raw.summaries === 'boolean' ? raw.summaries : DEFAULT_SETTINGS.summaries, theme: isTheme(raw.theme) ? raw.theme : systemTheme };
  } catch {
    return { ...DEFAULT_SETTINGS, theme: systemTheme };
  }
}

export function saveSettings(file: string, s: PetSettings): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ ...s, anchor: 'card' }, null, 2));
}

export function defaultPosition(primary: Rect): { x: number; y: number } {
  return { x: primary.x + primary.width - WINDOW_SIZE.width - 16, y: primary.y + primary.height - WINDOW_SIZE.height - 16 };
}

// Window position whose card (`card`, window-relative, default PET_RECT) lies fully inside `area`. The card
// is the visible part, so it is what gets clamped. The renderer reports the real card size, which can be
// wider than PET_RECT when the text is long. A card larger than the area keeps its top-left visible.
export function clampCard(pos: { x: number; y: number }, area: Rect, card: Rect = PET_RECT): { x: number; y: number } {
  const clampAxis = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, hi));
  return {
    x: clampAxis(pos.x, area.x - card.x, area.x + area.width - card.width - card.x),
    y: clampAxis(pos.y, area.y - card.y, area.y + area.height - card.height - card.y),
  };
}

// The new window position when the card rect changed, or null when the window already fits. Used once per
// card change, so a card that grew at the right edge is pulled back inside and saved a single time.
export function reclampForCard(pos: { x: number; y: number }, area: Rect, card: Rect): { x: number; y: number } | null {
  const c = clampCard(pos, area, card);
  return c.x === pos.x && c.y === pos.y ? null : c;
}

const cardRect = (pos: { x: number; y: number }): Rect =>
  ({ x: pos.x + PET_RECT.x, y: pos.y + PET_RECT.y, width: PET_RECT.width, height: PET_RECT.height });

const overlapArea = (a: Rect, b: Rect): number => {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};

// A saved position is kept on the work area it overlaps most, clamped so the card is fully on that screen.
export function placeWindow(saved: { x: number; y: number } | null, workAreas: Rect[], primary: Rect): { x: number; y: number } {
  if (saved) {
    const pos = windowAt(saved);
    const card = cardRect(pos);
    let best: Rect | null = null;
    let bestArea = 0;
    for (const a of workAreas) {
      const o = overlapArea(card, a);
      if (o > bestArea) { bestArea = o; best = a; }
    }
    if (best) return clampCard(pos, best);
  }
  return defaultPosition(primary);
}
