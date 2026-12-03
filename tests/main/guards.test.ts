import { describe, expect, it } from 'vitest';
import { isFinitePoint, isInteractiveArg, savedPosition } from '../../src/main/guards';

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
