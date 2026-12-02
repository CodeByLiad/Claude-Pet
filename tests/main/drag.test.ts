import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DragController, type DragDeps } from '../../src/main/drag';

function rig(over: Partial<DragDeps> = {}) {
  const state = { cursor: { x: 100, y: 100 }, pos: { x: 40, y: 50 } };
  const deps: DragDeps = {
    cursor: () => state.cursor,
    position: () => state.pos,
    move: vi.fn((x: number, y: number) => { state.pos = { x, y }; }),
    saved: vi.fn(),
    ...over,
  };
  return { state, deps, drag: new DragController(deps, 1000) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('DragController', () => {
  it('moves the window by the cursor delta from the grab point', () => {
    const { state, deps, drag } = rig();
    drag.start();
    state.cursor = { x: 130, y: 90 };
    drag.move();
    expect(deps.move).toHaveBeenLastCalledWith(70, 40);
  });

  it('ignores moves when no drag is active', () => {
    const { deps, drag } = rig();
    drag.move();
    expect(deps.move).not.toHaveBeenCalled();
  });

  it('saves the final position once when the drag ends', () => {
    const { state, deps, drag } = rig();
    drag.start();
    state.cursor = { x: 110, y: 110 };
    drag.move();
    drag.end();
    drag.end();
    expect(deps.saved).toHaveBeenCalledTimes(1);
    expect(deps.saved).toHaveBeenCalledWith({ x: 50, y: 60 });
  });

  it('ends a stuck drag after 1 s with no move', () => {
    const { deps, drag } = rig();
    drag.start();
    vi.advanceTimersByTime(999);
    expect(drag.active).toBe(true);
    vi.advanceTimersByTime(1);
    expect(drag.active).toBe(false);
    expect(deps.saved).toHaveBeenCalledTimes(1);
  });

  it('keeps the drag alive while moves keep arriving', () => {
    const { deps, drag } = rig();
    drag.start();
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(900);
      drag.move();
    }
    expect(drag.active).toBe(true);
    expect(deps.saved).not.toHaveBeenCalled();
  });

  it('does not save or move when the cursor is not a finite point', () => {
    const { deps, drag } = rig({ cursor: () => ({ x: NaN, y: 0 }) });
    drag.start();
    drag.move();
    expect(drag.active).toBe(false);
    expect(deps.move).not.toHaveBeenCalled();
  });
});
