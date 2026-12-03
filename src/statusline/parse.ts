import type { Usage, UsageWindow } from '../shared/usage';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** One window from Claude Code's rate_limits. Both fields must be finite numbers. */
function parseWindow(raw: unknown): UsageWindow | null {
  if (!isObject(raw)) return null;
  const { used_percentage: used, resets_at: resets } = raw;
  if (typeof used !== 'number' || !Number.isFinite(used)) return null;
  if (typeof resets !== 'number' || !Number.isFinite(resets)) return null;
  return {
    usedPercentage: Math.min(100, Math.max(0, used)),
    resetsAt: resets * 1000,
  };
}

/**
 * Converts the status line stdin JSON into Usage. Returns null when neither window is valid,
 * so the caller never overwrites the usage file with nothing.
 */
export function parseUsage(json: unknown, now: number = Date.now()): Usage | null {
  if (!isObject(json) || !isObject(json.rate_limits)) return null;
  const fiveHour = parseWindow(json.rate_limits.five_hour);
  const sevenDay = parseWindow(json.rate_limits.seven_day);
  if (!fiveHour && !sevenDay) return null;
  return { fiveHour, sevenDay, updated: now };
}
