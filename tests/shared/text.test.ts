import { describe, expect, it } from 'vitest';
import { truncateText, fitToWidth } from '../../src/shared/text';
import { capDetail } from '../../src/shared/session';

const bad = /[\uFFFD]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

describe('truncateText', () => {
  it('leaves short text alone', () => { expect(truncateText('hello', 5)).toBe('hello'); });
  it('cuts by code points and appends an ellipsis', () => { expect(truncateText('hello world', 6)).toBe('hello…'); });
  it('never splits a surrogate pair at the cut', () => {
    const t = 'ab😀😀😀';
    for (let n = 1; n <= 6; n++) {
      const r = truncateText(t, n);
      expect(bad.test(r)).toBe(false);
      expect(Array.from(r).length).toBeLessThanOrEqual(n);
    }
    expect(truncateText(t, 3)).toBe('ab…');
    expect(truncateText(t, 4)).toBe('ab😀…');
  });
  it('counts an emoji as one character', () => { expect(truncateText('😀😀😀', 3)).toBe('😀😀😀'); });
  it('handles a long path', () => {
    const p = 'Running cd D:/Projects/BOnline/VantaTrack/vt-fins' + '😀'.repeat(40);
    const r = truncateText(p, 60);
    expect(Array.from(r).length).toBe(60);
    expect(r.endsWith('…')).toBe(true);
    expect(bad.test(r)).toBe(false);
  });
});

describe('capDetail', () => {
  it('caps by code points without breaking a surrogate pair', () => {
    const r = capDetail('😀'.repeat(300));
    expect(bad.test(r)).toBe(false);
    expect(r.endsWith('…')).toBe(true);
  });
});

describe('fitToWidth', () => {
  const m = (s: string) => Array.from(s).length * 10;
  it('returns text that fits', () => { expect(fitToWidth(m, 'abc', 30)).toBe('abc'); });
  it('cuts by measured width and appends an ellipsis', () => { expect(fitToWidth(m, 'abcdefgh', 50)).toBe('abcd…'); });
  it('never splits an emoji at the cut', () => {
    const r = fitToWidth(m, 'ab😀😀😀😀', 40);
    expect(r).toBe('ab😀…');
    expect(bad.test(r)).toBe(false);
  });
  it('fits a long path within the width', () => {
    const r = fitToWidth(m, 'Running cd D:/Projects/BOnline/VantaTrack/vt-fins', 200);
    expect(m(r)).toBeLessThanOrEqual(200);
    expect(r.endsWith('…')).toBe(true);
  });
  it('returns just the ellipsis when nothing fits', () => { expect(fitToWidth(m, 'abc', 5)).toBe('…'); });
});
