import { describe, expect, it, vi } from 'vitest';
import { MAX_READ_ATTEMPTS, ReadRetries } from '../../src/main/summary/retries';

describe('ReadRetries', () => {
  it('returns the read value and does not retry a success', () => {
    const r = new ReadRetries();
    const read = vi.fn(() => 'hello');
    expect(r.attempt('k', read)).toBe('hello');
    expect(r.attempt('k', read)).toBe('hello');
    expect(read).toHaveBeenCalledTimes(2); // the caller decides when to stop; the helper never blocks a good read
  });

  it('treats null and empty results as failed reads', () => {
    const r = new ReadRetries();
    expect(r.attempt('k', () => null)).toBeNull();
    expect(r.attempt('k', () => '')).toBeNull();
  });

  it('retries a failed read on later refreshes, up to MAX_READ_ATTEMPTS, then gives up', () => {
    expect(MAX_READ_ATTEMPTS).toBe(5);
    const r = new ReadRetries();
    const read = vi.fn(() => null);
    for (let i = 0; i < 10; i++) r.attempt('k', read);
    expect(read).toHaveBeenCalledTimes(5);
  });

  it('returns the value once a retry succeeds', () => {
    const r = new ReadRetries();
    let n = 0;
    const read = () => (++n < 3 ? null : 'reply');
    expect(r.attempt('k', read)).toBeNull();
    expect(r.attempt('k', read)).toBeNull();
    expect(r.attempt('k', read)).toBe('reply');
  });

  it('keeps the budget per key', () => {
    const r = new ReadRetries();
    for (let i = 0; i < MAX_READ_ATTEMPTS; i++) r.attempt('a', () => null);
    const readB = vi.fn(() => null);
    r.attempt('b', readB);
    expect(readB).toHaveBeenCalledTimes(1);
  });
});
