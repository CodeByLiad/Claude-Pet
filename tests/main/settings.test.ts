import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, anchorOf, windowAt, PET_RECT, WINDOW_SIZE, defaultPosition, loadSettings, placeWindow, saveSettings, clampCard, reclampForCard, type Rect } from '../../src/main/settings';

// The widest card the renderer can draw: x 4, width 548 (WINDOW_W - 8 - CARD_X).
const WIDE_CARD: Rect = { x: 4, y: 163, width: 548, height: 91 };

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pet-settings-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const primary = { x: 0, y: 0, width: 1920, height: 1040 };

describe('settings file', () => {
  it('returns defaults for a missing or broken file', () => {
    expect(loadSettings(join(dir, 'none.json'))).toEqual(DEFAULT_SETTINGS);
    writeFileSync(join(dir, 'bad.json'), '{oops');
    expect(loadSettings(join(dir, 'bad.json'))).toEqual(DEFAULT_SETTINGS);
  });
  it('round-trips and ignores wrong types', () => {
    const f = join(dir, 's.json');
    saveSettings(f, { x: 10, y: 20, summaries: false, theme: 'light' });
    expect(loadSettings(f)).toEqual({ x: 10, y: 20, summaries: false, theme: 'light' });
    writeFileSync(f, JSON.stringify({ x: 'a', y: 5, summaries: 'yes', theme: 'blue' }));
    expect(loadSettings(f)).toEqual({ x: null, y: 265, summaries: true, theme: 'dark' });
  });
  it('takes the first-run theme from the system, and a saved theme wins', () => {
    expect(loadSettings(join(dir, 'none.json'), 'light').theme).toBe('light');
    expect(loadSettings(join(dir, 'none.json'), 'dark').theme).toBe('dark');
    const f = join(dir, 't.json');
    writeFileSync(f, JSON.stringify({ theme: 'dark' }));
    expect(loadSettings(f, 'light').theme).toBe('dark');
    writeFileSync(f, JSON.stringify({ theme: 'nope' }));
    expect(loadSettings(f, 'light').theme).toBe('light');
  });
});

describe('placement', () => {
  it('defaults to the bottom-right of the primary screen', () => {
    expect(defaultPosition(primary)).toEqual({ x: 1920 - WINDOW_SIZE.width - 16, y: 1040 - WINDOW_SIZE.height - 16 });
  });
  it('keeps a saved position whose mascot is on a screen', () => {
    expect(placeWindow({ x: 100, y: 100 }, [primary], primary)).toEqual(windowAt({ x: 100, y: 100 }));
  });
  it('accepts a position on a second monitor', () => {
    const second = { x: 1920, y: 0, width: 1920, height: 1080 };
    expect(placeWindow({ x: 2500, y: 300 }, [primary, second], primary)).toEqual(windowAt({ x: 2500, y: 300 }));
  });
  it('falls back to the default when the saved monitor is gone', () => {
    expect(placeWindow({ x: 2500, y: 300 }, [primary], primary)).toEqual(defaultPosition(primary));
    expect(placeWindow(null, [primary], primary)).toEqual(defaultPosition(primary));
  });
  it('pulls a saved card that hangs off the right edge back inside the screen', () => {
    // Window x 1800 puts the card at x 1804..2208 on a 1920-wide screen; it must come back to the edge.
    expect(placeWindow(anchorOf({ x: 1800, y: 100 }), [primary], primary)).toEqual({ x: 1512, y: 100 });
  });
  it('pulls a saved card that hangs off the bottom edge back inside the screen', () => {
    expect(placeWindow(anchorOf({ x: 100, y: 800 }), [primary], primary)).toEqual({ x: 100, y: 784 });
  });
});

describe('clampCard', () => {
  // Card top-left = window + (4, 160); card is 404 x 96. On 1920 x 1040 the window must stay within
  // x in [-4, 1512] and y in [-160, 784].
  const screen = { x: 0, y: 0, width: 1920, height: 1040 };

  it('leaves a position that is already inside unchanged', () => {
    expect(clampCard({ x: 100, y: 100 }, screen)).toEqual({ x: 100, y: 100 });
    expect(clampCard({ x: 1512, y: 784 }, screen)).toEqual({ x: 1512, y: 784 });
  });
  it('keeps a card that exactly touches an edge unchanged', () => {
    expect(clampCard({ x: -4, y: 100 }, screen)).toEqual({ x: -4, y: 100 });
    expect(clampCard({ x: 100, y: -160 }, screen)).toEqual({ x: 100, y: -160 });
  });
  it('clamps at the left edge', () => {
    expect(clampCard({ x: -50, y: 100 }, screen)).toEqual({ x: -4, y: 100 });
  });
  it('clamps at the right edge', () => {
    expect(clampCard({ x: 2000, y: 100 }, screen)).toEqual({ x: 1512, y: 100 });
  });
  it('clamps at the top edge', () => {
    expect(clampCard({ x: 100, y: -500 }, screen)).toEqual({ x: 100, y: -160 });
  });
  it('clamps at the bottom edge', () => {
    expect(clampCard({ x: 100, y: 900 }, screen)).toEqual({ x: 100, y: 784 });
  });
  it('clamps both axes at each corner', () => {
    expect(clampCard({ x: -999, y: -999 }, screen)).toEqual({ x: -4, y: -160 });
    expect(clampCard({ x: 9999, y: -999 }, screen)).toEqual({ x: 1512, y: -160 });
    expect(clampCard({ x: -999, y: 9999 }, screen)).toEqual({ x: -4, y: 784 });
    expect(clampCard({ x: 9999, y: 9999 }, screen)).toEqual({ x: 1512, y: 784 });
  });
  it('clamps to a second monitor that sits at a negative x', () => {
    const left = { x: -1920, y: 0, width: 1920, height: 1080 };
    // Card x range on this screen: -1924 (left) to -408 (right).
    expect(clampCard({ x: -2500, y: 100 }, left)).toEqual({ x: -1924, y: 100 });
    expect(clampCard({ x: -100, y: 100 }, left)).toEqual({ x: -408, y: 100 });
    expect(clampCard({ x: -1000, y: 100 }, left)).toEqual({ x: -1000, y: 100 });
  });
  it('keeps the top-left of the card visible when the card is larger than the work area', () => {
    const tiny = { x: 0, y: 0, width: 100, height: 50 };
    expect(clampCard({ x: 500, y: 500 }, tiny)).toEqual({ x: -4, y: -160 });
  });
  it('uses the default 404 px card when no card rect is given', () => {
    expect(clampCard({ x: 2000, y: 100 }, screen)).toEqual(clampCard({ x: 2000, y: 100 }, screen, PET_RECT));
    expect(clampCard({ x: 2000, y: 100 }, screen)).toEqual({ x: 1512, y: 100 });
  });
  it('clamps a 548 px wide card so its right side stops exactly at the work-area edge', () => {
    // Card right = window x + 4 + 548 must not pass 1920, so window x stops at 1368.
    const p = clampCard({ x: 2000, y: 100 }, screen, WIDE_CARD);
    expect(p).toEqual({ x: 1368, y: 100 });
    expect(p.x + WIDE_CARD.x + WIDE_CARD.width).toBe(screen.x + screen.width);
  });
});

describe('reclampForCard', () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1040 };

  it('moves a pet at the right edge back inside when its card grows wider', () => {
    // Window x 1512 puts the 404 px card's right side exactly on the edge; a 548 px card must move left.
    expect(reclampForCard({ x: 1512, y: 784 }, screen, WIDE_CARD)).toEqual({ x: 1368, y: 784 });
  });
  it('returns null when the window already fits, so nothing is moved or saved', () => {
    expect(reclampForCard({ x: 100, y: 100 }, screen, WIDE_CARD)).toBeNull();
    expect(reclampForCard({ x: 1368, y: 100 }, screen, WIDE_CARD)).toBeNull();
  });
  it('returns null for a card that shrinks or stays within the edge', () => {
    expect(reclampForCard({ x: 1368, y: 100 }, screen, PET_RECT)).toBeNull();
  });
});

describe('saved anchor', () => {
  it('round-trips a card anchor and converts it to a window position', () => {
    const a = anchorOf({ x: 300, y: 400 });
    expect(windowAt(a)).toEqual({ x: 300, y: 400 });
    expect(a.y).toBe(400 + PET_RECT.y + PET_RECT.height);
  });
  it('migrates an old saved window corner to the same on-screen bottom-left', () => {
    const f = join(dir, 'old.json');
    writeFileSync(f, JSON.stringify({ x: 100, y: 200, summaries: true, theme: 'dark' }));
    expect(loadSettings(f)).toMatchObject({ x: 100, y: 460 });
  });
  it('does not migrate twice', () => {
    const f = join(dir, 's.json');
    saveSettings(f, { x: 100, y: 460, summaries: true, theme: 'dark' });
    expect(loadSettings(f)).toMatchObject({ x: 100, y: 460 });
  });
});

describe('window geometry keeps the pet on screen', () => {
  it('places the default window fully inside the work area', () => {
    const p = defaultPosition(primary);
    expect(p.x + WINDOW_SIZE.width).toBeLessThanOrEqual(primary.width);
    expect(p.y + WINDOW_SIZE.height).toBeLessThanOrEqual(primary.height);
  });
  it('keeps the pet rect inside the window', () => {
    expect(PET_RECT.y + PET_RECT.height).toBeLessThanOrEqual(WINDOW_SIZE.height);
    expect(PET_RECT.x + PET_RECT.width).toBeLessThanOrEqual(WINDOW_SIZE.width);
  });
});
