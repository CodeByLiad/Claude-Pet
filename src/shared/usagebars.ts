import { ACCENT, LOW_COLOR } from './theme';
import type { Usage, UsageWindow } from './usage';

export interface UsageBar { label: string; fraction: number; text: string; color: string }

const LOW_PERCENT = 15;

// Percentage left in a window, or null when the window is missing or already reset.
export function percentLeft(w: UsageWindow | null, now: number): number | null {
  if (!w || !(w.resetsAt > now)) return null;
  return Math.min(100, Math.max(0, Math.round(100 - w.usedPercentage)));
}

export function formatReset(ms: number): string {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  if (m < 1) return '<1m';
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
}

export function barColor(left: number): string {
  return left < LOW_PERCENT ? LOW_COLOR : ACCENT;
}

function bar(label: string, w: UsageWindow | null, now: number): UsageBar {
  const left = percentLeft(w, now);
  if (left === null || !w) return { label, fraction: 0, text: '–', color: ACCENT };
  return { label, fraction: left / 100, text: `${left}% left · ${formatReset(w.resetsAt - now)}`, color: barColor(left) };
}

export function usageBars(u: Usage | null, now: number): UsageBar[] {
  return [bar('5h', u?.fiveHour ?? null, now), bar('Week', u?.sevenDay ?? null, now)];
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function parseWindow(v: unknown): UsageWindow | null {
  if (!v || typeof v !== 'object') return null;
  const { usedPercentage, resetsAt } = v as Record<string, unknown>;
  return finite(usedPercentage) && finite(resetsAt) ? { usedPercentage, resetsAt } : null;
}

// Validates parsed JSON from usageFile(). Anything that is not an object gives null.
export function parseUsage(raw: unknown): Usage | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  return { fiveHour: parseWindow(r.fiveHour), sevenDay: parseWindow(r.sevenDay), updated: finite(r.updated) ? r.updated : 0 };
}
