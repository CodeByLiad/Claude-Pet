import { beforeEach, describe, expect, it, vi } from 'vitest';

const { execFile } = vi.hoisted(() => ({ execFile: vi.fn() }));
vi.mock('node:child_process', () => ({ execFile }));

import { focusChainMac } from '../../src/main/jump/mac';

type Cb = (err: Error | null) => void;

describe('focusChainMac', () => {
  beforeEach(() => {
    execFile.mockReset();
  });

  it('passes the pid as a number inside an args array, never through a shell', async () => {
    execFile.mockImplementation((_c: string, _a: string[], _o: unknown, cb: Cb) => cb(null));
    expect(await focusChainMac([4321])).toBe(true);
    expect(execFile).toHaveBeenCalledTimes(1);
    const [cmd, args] = execFile.mock.calls[0];
    expect(cmd).toBe('osascript');
    expect(args[0]).toBe('-e');
    expect(args[1]).toContain('unix id is 4321 ');
  });

  it('walks outwards and stops at the first ancestor that activates', async () => {
    execFile
      .mockImplementationOnce((_c: string, _a: string[], _o: unknown, cb: Cb) => cb(new Error('no')))
      .mockImplementationOnce((_c: string, _a: string[], _o: unknown, cb: Cb) => cb(null));
    expect(await focusChainMac([10, 20, 30])).toBe(true);
    expect(execFile).toHaveBeenCalledTimes(2);
    expect(execFile.mock.calls[1][1][1]).toContain('unix id is 20 ');
  });

  it('returns false when no ancestor activates', async () => {
    execFile.mockImplementation((_c: string, _a: string[], _o: unknown, cb: Cb) => cb(new Error('no')));
    expect(await focusChainMac([10, 20])).toBe(false);
  });

  it('refuses non-integer pids without running osascript', async () => {
    expect(await focusChainMac([Number.NaN, 1.5, Number.POSITIVE_INFINITY])).toBe(false);
    expect(await focusChainMac(['1); do shell script "x"' as unknown as number])).toBe(false);
    expect(execFile).not.toHaveBeenCalled();
  });
});

describe('focusChainMac pid guard', () => {
  it('refuses zero and negative pids', async () => {
    expect(await focusChainMac([0, -1])).toBe(false);
    expect(execFile).not.toHaveBeenCalled();
  });
});
