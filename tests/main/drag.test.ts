import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DragController, type DragDeps } from '../../src/main/drag';
import { PET_RECT, type Rect } from '../../src/main/settings';

function rig(over: Partial<DragDeps> = {}) {
  const state = { cursor: { x: 100, y: 100 }, pos: { x: 40, y: 50 } };
  const deps: DragDeps = {
    cursor: () => state.cursor,
    position: () => state.pos,
    move: vi.fn((x: number, y: number) => { state.pos = { x, y }; }),
    saved: vi.fn(),
    workArea: vi.fn(() => ({ x: 0, y: 0, width: 1920, height: 1040 })),
    card: () => PET_RECT,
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

  it('stops the card at the right screen edge when dragged past it', () => {
    const { state, deps, drag } = rig({ workArea: vi.fn(() => ({ x: 0, y: 0, width: 1000, height: 800 })) });
    drag.start();
    state.cursor = { x: 900, y: 100 };
    drag.move();
    // Card right edge = window x + 4 + 404 must not pass 1000, so window x stops at 592.
    expect(deps.move).toHaveBeenLastCalledWith(592, 50);
    state.cursor = { x: 1500, y: 100 };
    drag.move();
    expect(deps.move).toHaveBeenLastCalledWith(592, 50);
  });

  it('stops a 548 px wide card at the right screen edge when dragged past it', () => {
    const wide: Rect = { x: 4, y: 163, width: 548, height: 91 };
    const { state, deps, drag } = rig({
      workArea: vi.fn(() => ({ x: 0, y: 0, width: 1000, height: 800 })),
      card: () => wide,
    });
    drag.start();
    state.cursor = { x: 900, y: 100 };
    drag.move();
    // Card right = window x + 4 + 548 must not pass 1000, so window x stops at 448.
    expect(deps.move).toHaveBeenLastCalledWith(448, 50);
    state.cursor = { x: 1500, y: 100 };
    drag.move();
    expect(deps.move).toHaveBeenLastCalledWith(448, 50);
  });

  it('uses the card rect current at drag end when saving the clamped position', () => {
    let card: Rect = PET_RECT;
    const { state, deps, drag } = rig({
      workArea: vi.fn(() => ({ x: 0, y: 0, width: 1000, height: 800 })),
      card: () => card,
    });
    state.pos = { x: 900, y: 50 };
    card = { x: 4, y: 163, width: 548, height: 91 };
    drag.start();
    drag.end();
    expect(deps.saved).toHaveBeenCalledWith({ x: 448, y: 50 });
  });

  it('looks up the work area of the display nearest the cursor', () => {
    const { state, deps, drag } = rig();
    drag.start();
    state.cursor = { x: 300, y: 120 };
    drag.move();
    expect(deps.workArea).toHaveBeenLastCalledWith({ x: 300, y: 120 });
  });

  it('clamps the saved position to the work area', () => {
    const { state, deps, drag } = rig();
    drag.start();
    state.pos = { x: -500, y: 50 };
    drag.end();
    // Card left edge = window x + 4 must not pass 0, so the saved window x is -4.
    expect(deps.saved).toHaveBeenCalledWith({ x: -4, y: 50 });
  });

  it('does not save or move when the cursor is not a finite point', () => {
    const { deps, drag } = rig({ cursor: () => ({ x: NaN, y: 0 }) });
    drag.start();
    drag.move();
    expect(drag.active).toBe(false);
    expect(deps.move).not.toHaveBeenCalled();
  });
});
