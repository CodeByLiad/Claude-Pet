import { describe, expect, it } from 'vitest';
import { PaintWatchdog } from '../../src/main/watchdog';

describe('PaintWatchdog', () => {
  it('does nothing while heartbeats keep arriving', () => {
    const w = new PaintWatchdog(0, 10_000, 60_000);
    for (let t = 1_000; t <= 60_000; t += 1_000) {
      w.beat(t);
      expect(w.check(t, true)).toBe('none');
    }
  });

  it('asks for a repaint once the heartbeat has been silent for the stale time', () => {
    const w = new PaintWatchdog(0, 10_000, 60_000);
    expect(w.check(9_999, true)).toBe('none');
    expect(w.check(10_000, true)).toBe('repaint');
    expect(w.check(11_000, true)).toBe('none');
  });

  it('reloads when a repaint did not bring the heartbeat back', () => {
    const w = new PaintWatchdog(0, 10_000, 60_000);
    expect(w.check(10_000, true)).toBe('repaint');
    expect(w.check(19_999, true)).toBe('none');
    expect(w.check(20_000, true)).toBe('reload');
  });

  it('a heartbeat after a repaint resets the cycle', () => {
    const w = new PaintWatchdog(0, 10_000, 60_000);
    expect(w.check(10_000, true)).toBe('repaint');
    w.beat(12_000);
    expect(w.check(20_000, true)).toBe('none');
    expect(w.check(22_000, true)).toBe('repaint');
  });

  it('gives a reloaded page the stale time to start, then starts over with a repaint', () => {
    const w = new PaintWatchdog(0, 10_000, 60_000);
    w.check(10_000, true);
    expect(w.check(20_000, true)).toBe('reload');
    expect(w.check(29_999, true)).toBe('none');
    expect(w.check(30_000, true)).toBe('repaint');
  });

  it('reloads at most once per reload gap', () => {
    const w = new PaintWatchdog(0, 10_000, 60_000);
    w.check(10_000, true);
    expect(w.check(20_000, true)).toBe('reload');
    expect(w.check(30_000, true)).toBe('repaint');
    expect(w.check(40_000, true)).toBe('none');
    expect(w.check(79_999, true)).toBe('none');
    expect(w.check(80_000, true)).toBe('reload');
  });

  it('never acts while the pet is inactive (hidden or screen locked), and starts fresh after', () => {
    const w = new PaintWatchdog(0, 10_000, 60_000);
    expect(w.check(50_000, false)).toBe('none');
    expect(w.check(59_999, true)).toBe('none');
    expect(w.check(60_000, true)).toBe('repaint');
  });
});
