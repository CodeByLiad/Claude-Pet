import { describe, expect, it } from 'vitest';
import { dragOnLeave, dragOnMove, type PointerState } from '../../src/renderer/pointer';

const IDLE: PointerState = { down: false, dragging: false };
const PRESSED: PointerState = { down: true, dragging: false };
const DRAGGING: PointerState = { down: true, dragging: true };
const LEFT = 1;

describe('dragOnMove', () => {
  it('starts a drag once the button is held and the pointer moved more than the threshold', () => {
    const r = dragOnMove(PRESSED, LEFT, true);
    expect(r.events).toEqual(['start', 'move']);
    expect(r.state).toEqual(DRAGGING);
  });

  it('does not start a drag for a small movement', () => {
    const r = dragOnMove(PRESSED, LEFT, false);
    expect(r.events).toEqual([]);
    expect(r.state).toEqual(PRESSED);
  });

  it('keeps sending moves while the button stays down, however long the pause', () => {
    let s = DRAGGING;
    for (let i = 0; i < 10; i++) {
      const r = dragOnMove(s, LEFT, false);
      expect(r.events).toEqual(['move']);
      s = r.state;
    }
    expect(s).toEqual(DRAGGING);
  });

  it('ends the drag when a move arrives with the button released (mouseup missed outside the window)', () => {
    const r = dragOnMove(DRAGGING, 0, false);
    expect(r.events).toEqual(['end']);
    expect(r.state).toEqual(IDLE);
  });

  it('clears a stale press without starting a drag when the button is already up', () => {
    const r = dragOnMove(PRESSED, 0, true);
    expect(r.events).toEqual([]);
    expect(r.state).toEqual(IDLE);
  });

  it('does nothing when idle and the button is up', () => {
    const r = dragOnMove(IDLE, 0, true);
    expect(r.events).toEqual([]);
    expect(r.state).toEqual(IDLE);
  });
});

describe('dragOnLeave', () => {
  it('ends a drag when the pointer leaves with no button held', () => {
    expect(dragOnLeave(DRAGGING, 0)).toEqual({ state: IDLE, events: ['end'] });
    expect(dragOnLeave(PRESSED, 0)).toEqual({ state: IDLE, events: [] });
  });
  it('keeps the drag while the button is held', () => {
    expect(dragOnLeave(DRAGGING, LEFT)).toEqual({ state: DRAGGING, events: [] });
  });
});
