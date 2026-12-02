import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface PetSettings { x: number | null; y: number | null; summaries: boolean }
export const DEFAULT_SETTINGS: PetSettings = { x: null, y: null, summaries: true };

export interface Rect { x: number; y: number; width: number; height: number }
export const WINDOW_SIZE = { width: 560, height: 170 };
export const PET_RECT: Rect = { x: 0, y: 110, width: 130, height: 60 };

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function loadSettings(file: string): PetSettings {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    return { x: num(raw.x), y: num(raw.y), summaries: typeof raw.summaries === 'boolean' ? raw.summaries : DEFAULT_SETTINGS.summaries };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(file: string, s: PetSettings): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(s, null, 2));
}

export function defaultPosition(primary: Rect): { x: number; y: number } {
  return { x: primary.x + primary.width - WINDOW_SIZE.width - 16, y: primary.y + primary.height - WINDOW_SIZE.height - 16 };
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

export function placeWindow(saved: { x: number; y: number } | null, workAreas: Rect[], primary: Rect): { x: number; y: number } {
  if (saved) {
    const pet: Rect = { x: saved.x + PET_RECT.x, y: saved.y + PET_RECT.y, width: PET_RECT.width, height: PET_RECT.height };
    if (workAreas.some((a) => overlaps(pet, a))) return saved;
  }
  return defaultPosition(primary);
}
