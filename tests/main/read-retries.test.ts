import { describe, expect, it, vi } from 'vitest';
import { ReadRetries, READ_WINDOW_MS } from '../../src/main/summary/retries';

// A fake clock: each test moves `t` forward explicitly, so the window is deterministic.
function clock() {
  let t = 0;
  return { now: () => t, set: (ms: number) => { t = ms; } };
}

describe('ReadRetries', () => {
  it('returns the read value and does not retry a success', () => {
    const c = clock();
    const r = new ReadRetries(c.now);
    const read = vi.fn(() => 'hello');
    expect(r.attempt('k', read)).toBe('hello');
    c.set(1000);
    expect(r.attempt('k', read)).toBe('hello');
    expect(read).toHaveBeenCalledTimes(2); // the caller decides when to stop; the helper never blocks a good read
  });

  it('treats null and empty results as failed reads', () => {
    const c = clock();
    const r = new ReadRetries(c.now);
    expect(r.attempt('k', () => null)).toBeNull();
    c.set(1000);
    expect(r.attempt('k', () => '')).toBeNull();
  });

  it('allows many attempts within 30 s of the first attempt', () => {
    expect(READ_WINDOW_MS).toBe(30_000);
    const c = clock();
    const r = new ReadRetries(c.now);
    const read = vi.fn(() => null);
    for (let t = 0; t <= 29_000; t += 1000) {
      c.set(t);
      r.attempt('k', read);
    }
    expect(read).toHaveBeenCalledTimes(30);
  });

  it('refuses an attempt more than 30 s after the first attempt', () => {
    const c = clock();
    const r = new ReadRetries(c.now);
    const read = vi.fn(() => null);
    for (let t = 0; t <= 30_000; t += 1000) {
      c.set(t);
      r.attempt('k', read);
    }
    expect(read).toHaveBeenCalledTimes(31); // exactly 30 s is still inside the window
    c.set(31_000); // 1 s after the last read, so only the window can refuse this one
    expect(r.attempt('k', read)).toBeNull();
    expect(read).toHaveBeenCalledTimes(31); // refused: the read is not run at all
  });

  it('runs at most one read per refresh tick for a key', () => {
    const c = clock();
    const r = new ReadRetries(c.now);
    const read = vi.fn(() => null);
    c.set(5000);
    r.attempt('k', read); // doneText
    r.attempt('k', read); // ensureSummaries, same refresh
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('returns the value once a retry succeeds', () => {
    const c = clock();
    const r = new ReadRetries(c.now);
    let n = 0;
    const read = () => (++n < 3 ? null : 'reply');
    expect(r.attempt('k', read)).toBeNull();
    c.set(1000);
    expect(r.attempt('k', read)).toBeNull();
    c.set(2000);
    expect(r.attempt('k', read)).toBe('reply');
  });

  it('keeps each key independent', () => {
    const c = clock();
    const r = new ReadRetries(c.now);
    const readA = vi.fn(() => null);
    const readB = vi.fn(() => null);
    c.set(0);
    r.attempt('a', readA);
    c.set(25_000);
    r.attempt('b', readB); // b's window starts at 25 s, so it is not closed when a's is
    c.set(30_001);
    r.attempt('a', readA);
    expect(readA).toHaveBeenCalledTimes(1); // a's window closed at 30 s
    r.attempt('b', readB);
    expect(readB).toHaveBeenCalledTimes(2); // b is still inside its own window
  });
});
