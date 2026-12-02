import { describe, expect, it } from 'vitest';
import { ACCENT, LOW_COLOR, PALETTES, isTheme } from '../../src/shared/theme';

describe('theme', () => {
  it('has the Claude palettes', () => {
    expect(PALETTES.dark).toEqual({ bg: '#262624', text: '#F5F4ED', muted: '#A6A39A', border: '#3A3936' });
    expect(PALETTES.light).toEqual({ bg: '#FAF9F5', text: '#1F1E1D', muted: '#6B6A65', border: '#E5E3DA' });
    expect(ACCENT).toBe('#D97757');
    expect(LOW_COLOR).toBe('#C4554D');
  });
  it('accepts only light or dark', () => {
    expect(isTheme('light')).toBe(true);
    expect(isTheme('dark')).toBe(true);
    expect(isTheme('blue')).toBe(false);
    expect(isTheme(undefined)).toBe(false);
  });
});
