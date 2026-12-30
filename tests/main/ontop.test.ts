import { describe, expect, it, vi } from 'vitest';
import { isBuried, type ZOrder } from '../../src/main/ontop';

interface Win { visible: boolean; topmost: boolean }

// stack[0] is the front window. Handles are indexes, offset by 1 because 0 means "no window".
function zorder(stack: Win[]): ZOrder {
  return {
    above: (h) => h - 1,
    visible: (h) => stack[h - 1].visible,
    topmost: (h) => stack[h - 1].topmost,
  };
}
const pet: Win = { visible: true, topmost: true };
const normal: Win = { visible: true, topmost: false };

describe('isBuried', () => {
  it('is false when the pet is the front window', () => {
    expect(isBuried(1, zorder([pet, normal]))).toBe(false);
  });

  it('is true when a normal window is above the pet, even behind other always-on-top windows', () => {
    expect(isBuried(2, zorder([normal, pet]))).toBe(true);
    expect(isBuried(3, zorder([normal, pet, pet]))).toBe(true);
  });

  it('leaves other always-on-top windows above the pet alone', () => {
    expect(isBuried(3, zorder([pet, pet, pet]))).toBe(false);
  });

  it('ignores hidden normal windows', () => {
    expect(isBuried(2, zorder([{ visible: false, topmost: false }, pet]))).toBe(false);
  });

  it('stops after the limit when the window order changes under it and never ends', () => {
    const above = vi.fn(() => 7);
    expect(isBuried(1, { above, visible: () => true, topmost: () => true }, 50)).toBe(false);
    expect(above).toHaveBeenCalledTimes(50);
  });
});
