import { describe, expect, it } from 'vitest';
import { barColor, formatReset, parseUsage, percentLeft, usageBars } from '../../src/shared/usagebars';
import { ACCENT, LOW_COLOR } from '../../src/shared/theme';

const now = 1_000_000_000;
const MIN = 60_000;
const HOUR = 60 * MIN;

describe('percentLeft', () => {
  it('is 100 minus the used percentage, rounded and clamped', () => {
    expect(percentLeft({ usedPercentage: 38, resetsAt: now + HOUR }, now)).toBe(62);
    expect(percentLeft({ usedPercentage: 38.4, resetsAt: now + HOUR }, now)).toBe(62);
    expect(percentLeft({ usedPercentage: 130, resetsAt: now + HOUR }, now)).toBe(0);
    expect(percentLeft({ usedPercentage: -5, resetsAt: now + HOUR }, now)).toBe(100);
  });
  it('is null for a missing window or one that already reset', () => {
    expect(percentLeft(null, now)).toBeNull();
    expect(percentLeft({ usedPercentage: 10, resetsAt: now }, now)).toBeNull();
    expect(percentLeft({ usedPercentage: 10, resetsAt: now - 1 }, now)).toBeNull();
  });
});

describe('formatReset', () => {
  it('formats the time until reset', () => {
    expect(formatReset(30_000)).toBe('<1m');
    expect(formatReset(45 * MIN)).toBe('45m');
    expect(formatReset(2 * HOUR + 10 * MIN)).toBe('2h 10m');
    expect(formatReset(3 * 24 * HOUR + 4 * HOUR + 5 * MIN)).toBe('3d 4h');
  });
});

describe('barColor', () => {
  it('is orange, and red below 15% left', () => {
    expect(barColor(62)).toBe(ACCENT);
    expect(barColor(15)).toBe(ACCENT);
    expect(barColor(14)).toBe(LOW_COLOR);
    expect(barColor(0)).toBe(LOW_COLOR);
  });
});

describe('usageBars', () => {
  it('builds the 5h and Week bars', () => {
    const bars = usageBars({ fiveHour: { usedPercentage: 38, resetsAt: now + 2 * HOUR + 10 * MIN }, sevenDay: null, updated: now }, now);
    expect(bars).toEqual([
      { label: '5h', fraction: 0.62, text: '62% left · 2h 10m', color: ACCENT },
      { label: 'Week', fraction: 0, text: '–', color: ACCENT },
    ]);
  });
  it('shows a dash for everything when there is no usage', () => {
    expect(usageBars(null, now).map((b) => b.text)).toEqual(['–', '–']);
  });
  it('uses red when little is left', () => {
    const bars = usageBars({ fiveHour: { usedPercentage: 90, resetsAt: now + HOUR }, sevenDay: null, updated: now }, now);
    expect(bars[0].color).toBe(LOW_COLOR);
  });
});

describe('parseUsage', () => {
  it('accepts the Usage shape and rejects junk', () => {
    const ok = { fiveHour: { usedPercentage: 1, resetsAt: 5 }, sevenDay: null, updated: 3 };
    expect(parseUsage(ok)).toEqual(ok);
    expect(parseUsage(null)).toBeNull();
    expect(parseUsage('x')).toBeNull();
    expect(parseUsage({ fiveHour: { usedPercentage: 'a', resetsAt: 5 } })).toEqual({ fiveHour: null, sevenDay: null, updated: 0 });
  });
});
