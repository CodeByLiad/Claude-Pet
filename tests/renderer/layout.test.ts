import { describe, expect, it } from 'vitest';
import { inside, cardGeometry, sameBox, CARD_MIN_W, MASCOT_SCALE, shouldShowBadge, wrapText, WINDOW_H, WINDOW_W, PET_BOX } from '../../src/renderer/layout';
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

describe('cardGeometry', () => {
  it('anchors the card above the window bottom, taller with a project line', () => {
    const a = cardGeometry(300, true);
    const b = cardGeometry(300, false);
    expect(a.card.h).toBeGreaterThan(b.card.h);
    expect(a.card.y + a.card.h).toBe(b.card.y + b.card.h);
    expect(a.card.y + a.card.h).toBeLessThanOrEqual(WINDOW_H);
  });
  it('keeps the card inside the window and at least the minimum width', () => {
    const big = cardGeometry(5000, true);
    expect(big.card.x).toBeGreaterThanOrEqual(0);
    expect(big.card.x + big.card.w).toBeLessThanOrEqual(WINDOW_W);
    expect(cardGeometry(10, true).card.w).toBeGreaterThanOrEqual(CARD_MIN_W);
    expect(cardGeometry(10, true).textMaxW).toBeGreaterThan(0);
  });
  it('centres the mascot vertically inside the card, left of the text', () => {
    for (const hasProject of [true, false]) {
      const g = cardGeometry(300, hasProject);
      expect(g.mascot.y - g.card.y).toBe(g.card.y + g.card.h - (g.mascot.y + g.mascot.h));
      expect(g.mascot.x).toBeGreaterThanOrEqual(g.card.x + 8);
      expect(g.mascot.x + g.mascot.w).toBeLessThanOrEqual(g.textX);
      expect(g.textX + g.textMaxW).toBeLessThanOrEqual(g.card.x + g.card.w);
    }
  });
  it('fits the card inside the pinned pet box for any content', () => {
    for (const w of [10, 300, 5000]) for (const p of [true, false]) {
      const c = cardGeometry(w, p).card;
      expect(c.x).toBeGreaterThanOrEqual(PET_BOX.x);
      expect(c.y).toBeGreaterThanOrEqual(PET_BOX.y);
      expect(c.y + c.h).toBeLessThanOrEqual(PET_BOX.y + PET_BOX.h);
    }
  });
});

describe('sameBox', () => {
  it('is true only when all four fields match, so a changed card is reported', () => {
    const a = { x: 4, y: 163, w: 404, h: 91 };
    expect(sameBox(a, { ...a })).toBe(true);
    expect(sameBox(a, { ...a, w: 548 })).toBe(false);
    expect(sameBox(a, { ...a, y: 160 })).toBe(false);
    expect(sameBox(a, { ...a, h: 76 })).toBe(false);
  });
});

describe('mascot scale', () => {
  it('is one fixed scale for every mood', () => {
    expect(MASCOT_SCALE).toBeCloseTo(60 / 110, 5);
  });
});
