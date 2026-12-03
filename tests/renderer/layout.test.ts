import { describe, expect, it } from 'vitest';
import { inside, pillGeometry, PILL_MIN_W, shouldShowBadge, wrapText, WINDOW_H, WINDOW_W, PET_BOX } from '../../src/renderer/layout';
import { PET_RECT, WINDOW_SIZE } from '../../src/main/settings';

const measure = (s: string) => s.length * 10;

describe('inside', () => {
  it('tests points against a box, edges included on the left/top only', () => {
    const b = { x: 10, y: 10, w: 20, h: 20 };
    expect(inside(10, 10, b)).toBe(true);
    expect(inside(29, 29, b)).toBe(true);
    expect(inside(30, 15, b)).toBe(false);
    expect(inside(5, 15, b)).toBe(false);
  });
});

describe('wrapText', () => {
  it('wraps on spaces to fit the width', () => {
    expect(wrapText(measure, 'aaa bbb ccc', 70, 5)).toEqual(['aaa bbb', 'ccc']);
  });
  it('keeps explicit newlines', () => {
    expect(wrapText(measure, 'one\ntwo', 100, 5)).toEqual(['one', 'two']);
  });
  it('limits lines and marks the cut with an ellipsis', () => {
    expect(wrapText(measure, 'aa bb cc dd', 20, 2)).toEqual(['aa', 'bb…']);
  });
  it('hard-cuts a single word longer than the width', () => {
    expect(wrapText(measure, 'abcdefghij', 50, 3)).toEqual(['abcde', 'fghij']);
  });
});

describe('renderer and main process agree on the window geometry', () => {
  it('uses the same window size as settings.ts', () => {
    expect({ width: WINDOW_W, height: WINDOW_H }).toEqual(WINDOW_SIZE);
  });
  it('uses the same pet box as settings.ts', () => {
    expect({ x: PET_BOX.x, y: PET_BOX.y, w: PET_BOX.w, h: PET_BOX.h }).toEqual({
      x: PET_RECT.x,
      y: PET_RECT.y,
      w: PET_RECT.width,
      h: PET_RECT.height,
    });
  });
});

describe('shouldShowBadge', () => {
  it('hides the session count unless the pet is hovered', () => {
    expect(shouldShowBadge(3, false)).toBe(false);
  });
  it('shows the session count on hover when more than one session runs', () => {
    expect(shouldShowBadge(2, true)).toBe(true);
  });
  it('hides the badge for a single session even on hover', () => {
    expect(shouldShowBadge(1, true)).toBe(false);
  });
});

describe('pillGeometry', () => {
  it('anchors the pill above the window bottom, taller with a project line', () => {
    const a = pillGeometry(300, true);
    const b = pillGeometry(300, false);
    expect(a.h).toBeGreaterThan(b.h);
    expect(a.y + a.h).toBe(b.y + b.h);
    expect(a.y + a.h).toBeLessThanOrEqual(WINDOW_H);
  });
  it('keeps the pill inside the window and at least the bar width', () => {
    const big = pillGeometry(5000, true);
    expect(big.x + big.w).toBeLessThanOrEqual(WINDOW_W);
    expect(pillGeometry(10, true).w).toBeGreaterThanOrEqual(PILL_MIN_W);
  });
});
