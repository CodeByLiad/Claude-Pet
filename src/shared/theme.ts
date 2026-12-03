export type Theme = 'light' | 'dark';
export interface Palette { bg: string; text: string; muted: string; border: string }

export const PALETTES: Record<Theme, Palette> = {
  dark: { bg: '#262624', text: '#F5F4ED', muted: '#A6A39A', border: '#3A3936' },
  light: { bg: '#FAF9F5', text: '#1F1E1D', muted: '#6B6A65', border: '#E5E3DA' },
};
export const ACCENT = '#D97757';
export const LOW_COLOR = '#C4554D';

export function isTheme(v: unknown): v is Theme {
  return v === 'light' || v === 'dark';
}
