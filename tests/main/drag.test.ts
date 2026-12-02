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
  return { state, deps, drag: new DragController(deps) };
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

  it('keeps the drag alive across a pause, so a move after a long gap still moves the window', () => {
    const { state, deps, drag } = rig();
    drag.start();
    state.cursor = { x: 120, y: 100 };
    drag.move();
    expect(deps.move).toHaveBeenLastCalledWith(60, 50);
    expect(drag.active).toBe(true);

    // Several seconds pass with the button held and no motion, which used to end the drag after 1 s.
    vi.advanceTimersByTime(5000);
    expect(drag.active).toBe(true);
    state.cursor = { x: 150, y: 100 };
    drag.move();
    expect(deps.move).toHaveBeenLastCalledWith(90, 50);
    expect(deps.saved).not.toHaveBeenCalled();

    state.cursor = { x: 160, y: 120 };
    drag.move();
    drag.end();
    expect(deps.move).toHaveBeenLastCalledWith(100, 70);
    expect(deps.saved).toHaveBeenCalledTimes(1);
    expect(deps.saved).toHaveBeenCalledWith({ x: 100, y: 70 });
  });

  it('does not save or move when the cursor is not a finite point', () => {
    const { deps, drag } = rig({ cursor: () => ({ x: NaN, y: 0 }) });
    drag.start();
    drag.move();
    expect(drag.active).toBe(false);
    expect(deps.move).not.toHaveBeenCalled();
  });
});
