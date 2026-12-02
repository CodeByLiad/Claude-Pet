import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HideTimer } from '../../src/main/hide';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('HideTimer', () => {
  it('fires once after the delay', () => {
    const t = new HideTimer(1000);
    const fire = vi.fn();
    t.start(fire);
    vi.advanceTimersByTime(999);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledTimes(1);
    expect(t.pending).toBe(false);
  });

  it('keeps one timer when started twice: only the latest callback fires, once', () => {
    const t = new HideTimer(1000);
    const first = vi.fn();
    const second = vi.fn();
    t.start(first);
    vi.advanceTimersByTime(500);
    t.start(second);
    vi.advanceTimersByTime(1000);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clear() cancels a pending timer', () => {
    const t = new HideTimer(1000);
    const fire = vi.fn();
    t.start(fire);
    expect(t.pending).toBe(true);
    t.clear();
    expect(t.pending).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(fire).not.toHaveBeenCalled();
  });

  it('clear() with nothing pending is a no-op', () => {
    const t = new HideTimer(1000);
    expect(() => t.clear()).not.toThrow();
  });
});
