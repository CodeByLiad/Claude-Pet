import { describe, expect, it } from 'vitest';
import { inside, wrapText } from '../../src/renderer/layout';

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
