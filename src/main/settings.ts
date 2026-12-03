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

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

export function placeWindow(saved: { x: number; y: number } | null, workAreas: Rect[], primary: Rect): { x: number; y: number } {
  if (saved) {
    const pos = windowAt(saved);
    const pet: Rect = { x: pos.x + PET_RECT.x, y: pos.y + PET_RECT.y, width: PET_RECT.width, height: PET_RECT.height };
    if (workAreas.some((a) => overlaps(pet, a))) return pos;
  }
  return defaultPosition(primary);
}
