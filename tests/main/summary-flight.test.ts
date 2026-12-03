import { describe, expect, it } from 'vitest';
import { SingleFlight } from '../../src/main/summary/flight';

describe('SingleFlight', () => {
  it('runs one job per key while it is in flight', async () => {
    const f = new SingleFlight();
    let release!: () => void;
    const first = f.start('k', () => new Promise<void>((r) => { release = r; }));
    let secondRan = false;
    const second = f.start('k', async () => { secondRan = true; });
    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(secondRan).toBe(false);
    release();
    await new Promise((r) => setTimeout(r, 0));
    expect(f.busy('k')).toBe(false);
  });

  it('allows different keys to run together', () => {
    const f = new SingleFlight();
    expect(f.start('a', () => new Promise(() => {}))).toBe(true);
    expect(f.start('b', () => new Promise(() => {}))).toBe(true);
  });

  it('clears the key when the job rejects, so it can run again', async () => {
    const f = new SingleFlight();
    f.start('k', () => Promise.reject(new Error('boom')));
    await new Promise((r) => setTimeout(r, 0));
    expect(f.busy('k')).toBe(false);
    expect(f.start('k', async () => {})).toBe(true);
  });
});
