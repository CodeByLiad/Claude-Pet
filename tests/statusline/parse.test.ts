import { describe, expect, it } from 'vitest';
import { parseUsage } from '../../src/statusline/parse';

const NOW = 1_700_000_000_000;

describe('parseUsage', () => {
  it('converts both windows from seconds to milliseconds', () => {
    const usage = parseUsage(
      {
        rate_limits: {
          five_hour: { used_percentage: 42.5, resets_at: 1_700_003_600 },
          seven_day: { used_percentage: 7, resets_at: 1_700_600_000 },
        },
      },
      NOW,
    );
    expect(usage).toEqual({
      fiveHour: { usedPercentage: 42.5, resetsAt: 1_700_003_600_000 },
      sevenDay: { usedPercentage: 7, resetsAt: 1_700_600_000_000 },
      updated: NOW,
    });
  });

  it('keeps a window that is missing as null and still returns the other', () => {
    const usage = parseUsage({ rate_limits: { seven_day: { used_percentage: 10, resets_at: 1_700_600_000 } } }, NOW);
    expect(usage?.fiveHour).toBeNull();
    expect(usage?.sevenDay).toEqual({ usedPercentage: 10, resetsAt: 1_700_600_000_000 });
  });

  it('drops a window that has only one of its two fields', () => {
    const usage = parseUsage(
      {
        rate_limits: {
          five_hour: { used_percentage: 10 },
          seven_day: { resets_at: 1_700_600_000 },
        },
      },
      NOW,
    );
    expect(usage).toBeNull();
  });

  it('returns null when rate_limits is absent', () => {
    expect(parseUsage({ model: { id: 'x' } }, NOW)).toBeNull();
  });

  it('returns null for garbage input', () => {
    for (const bad of [null, undefined, 'text', 42, true, [], { rate_limits: null }, { rate_limits: 'x' }, { rate_limits: [] }]) {
      expect(parseUsage(bad, NOW)).toBeNull();
    }
  });

  it('rejects non-numeric and non-finite values', () => {
    const windows = [
      { used_percentage: '50', resets_at: 1_700_003_600 },
      { used_percentage: NaN, resets_at: 1_700_003_600 },
      { used_percentage: 50, resets_at: Infinity },
      { used_percentage: null, resets_at: 1_700_003_600 },
      { used_percentage: 50, resets_at: '1700003600' },
    ];
    for (const w of windows) {
      expect(parseUsage({ rate_limits: { five_hour: w } }, NOW)).toBeNull();
    }
  });

  it('clamps used_percentage to 0-100', () => {
    const high = parseUsage({ rate_limits: { five_hour: { used_percentage: 150, resets_at: 1_700_003_600 } } }, NOW);
    const low = parseUsage({ rate_limits: { five_hour: { used_percentage: -5, resets_at: 1_700_003_600 } } }, NOW);
    expect(high?.fiveHour?.usedPercentage).toBe(100);
    expect(low?.fiveHour?.usedPercentage).toBe(0);
  });

  it('defaults updated to the current time', () => {
    const before = Date.now();
    const usage = parseUsage({ rate_limits: { five_hour: { used_percentage: 1, resets_at: 1_700_003_600 } } });
    expect(usage?.updated).toBeGreaterThanOrEqual(before);
  });
});
