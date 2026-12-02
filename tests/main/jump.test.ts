import { describe, expect, it } from 'vitest';
import { chooseWindow } from '../../src/main/jump/choose';

describe('chooseWindow', () => {
  const windows = [
    { handle: 'explorer', pid: 100 },
    { handle: 'terminal', pid: 200 },
    { handle: 'console', pid: 300 },
  ];
  it('picks the nearest ancestor that owns a window', () => {
    expect(chooseWindow([500, 400, 300, 200, 100], windows)?.handle).toBe('console');
    expect(chooseWindow([500, 400, 200, 100], windows)?.handle).toBe('terminal');
  });
  it('returns null when no ancestor has a window', () => {
    expect(chooseWindow([500, 400], windows)).toBeNull();
    expect(chooseWindow([], windows)).toBeNull();
  });
});
