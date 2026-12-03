import { describe, expect, it } from 'vitest';
import { isFinitePoint, isInteractiveArg, savedPosition, validCardRect } from '../../src/main/guards';
import { PET_RECT, WINDOW_SIZE } from '../../src/main/settings';

describe('validCardRect', () => {
  it('accepts a card rect inside the window and returns it as a Rect', () => {
    expect(validCardRect({ x: 4, y: 163, w: 548, h: 91 })).toEqual({ x: 4, y: 163, width: 548, height: 91 });
    expect(validCardRect({ x: PET_RECT.x, y: PET_RECT.y, w: PET_RECT.width, h: PET_RECT.height })).toEqual({ x: 4, y: 160, width: 404, height: 96 });
  });
  it('accepts a rect that touches the window edges exactly', () => {
    expect(validCardRect({ x: 0, y: 0, w: WINDOW_SIZE.width, h: WINDOW_SIZE.height })).not.toBeNull();
  });
  it('rejects non-finite or non-number fields', () => {
    for (const bad of [NaN, Infinity, -Infinity, '4', null, undefined, true]) {
      expect(validCardRect({ x: bad, y: 0, w: 10, h: 10 })).toBeNull();
      expect(validCardRect({ x: 0, y: bad, w: 10, h: 10 })).toBeNull();
      expect(validCardRect({ x: 0, y: 0, w: bad, h: 10 })).toBeNull();
      expect(validCardRect({ x: 0, y: 0, w: 10, h: bad })).toBeNull();
    }
  });
  it('rejects a missing field or a non-object', () => {
    expect(validCardRect({ x: 0, y: 0, w: 10 })).toBeNull();
    for (const v of [null, undefined, 5, 'card', [0, 0, 10, 10]]) expect(validCardRect(v)).toBeNull();
  });
  it('rejects a zero or negative width or height', () => {
    expect(validCardRect({ x: 4, y: 4, w: 0, h: 10 })).toBeNull();
    expect(validCardRect({ x: 4, y: 4, w: 10, h: 0 })).toBeNull();
    expect(validCardRect({ x: 4, y: 4, w: -10, h: 10 })).toBeNull();
    expect(validCardRect({ x: 4, y: 4, w: 10, h: -1 })).toBeNull();
  });
  it('rejects a rect that leaves the window', () => {
    expect(validCardRect({ x: -1, y: 0, w: 10, h: 10 })).toBeNull();
    expect(validCardRect({ x: 0, y: -1, w: 10, h: 10 })).toBeNull();
    expect(validCardRect({ x: 4, y: 0, w: WINDOW_SIZE.width, h: 10 })).toBeNull();
    expect(validCardRect({ x: 0, y: 200, w: 10, h: WINDOW_SIZE.height - 199 })).toBeNull();
  });
});

describe('savedPosition', () => {
  it('returns the saved pair when both coordinates are numbers', () => {
    expect(savedPosition({ x: 10, y: 20, summaries: true, theme: 'dark' })).toEqual({ x: 10, y: 20 });
  });

  it('treats a partial pair as no saved position', () => {
    expect(savedPosition({ x: null, y: 5, summaries: true, theme: 'dark' })).toBeNull();
    expect(savedPosition({ x: 5, y: null, summaries: true, theme: 'dark' })).toBeNull();
  });

  it('returns null when nothing is saved', () => {
    expect(savedPosition({ x: null, y: null, summaries: true, theme: 'dark' })).toBeNull();
  });
});

describe('isInteractiveArg', () => {
  it('accepts only real booleans', () => {
    expect(isInteractiveArg(true)).toBe(true);
    expect(isInteractiveArg(false)).toBe(true);
  });

  it('rejects anything else from the renderer', () => {
    for (const v of [1, 0, 'true', null, undefined, {}, [], NaN]) {
      expect(isInteractiveArg(v)).toBe(false);
    }
  });
});

describe('isFinitePoint', () => {
  it('accepts finite x and y', () => {
    expect(isFinitePoint({ x: -3, y: 0 })).toBe(true);
  });

  it('rejects NaN, Infinity and missing fields', () => {
    expect(isFinitePoint({ x: NaN, y: 1 })).toBe(false);
    expect(isFinitePoint({ x: 1, y: Infinity })).toBe(false);
    expect(isFinitePoint({ x: 1 })).toBe(false);
    expect(isFinitePoint(null)).toBe(false);
  });
});
