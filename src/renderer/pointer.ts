// Pure pointer logic for the pet window. Kept free of the DOM so it can be unit-tested.

export interface PointerState { down: boolean; dragging: boolean }

export type DragEvent = 'start' | 'move' | 'end';

const IDLE: PointerState = { down: false, dragging: false };

// Decides the drag IPC events for one mousemove.
// `buttons` is MouseEvent.buttons (bit 0 is the primary button). When it shows the button is up, the
// press is over even if no mouseup reached the window (released outside it), so a drag ends here.
export function dragOnMove(
  s: PointerState,
  buttons: number,
  movedFar: boolean,
): { state: PointerState; events: DragEvent[] } {
  if ((buttons & 1) === 0) {
    return { state: IDLE, events: s.dragging ? ['end'] : [] };
  }
  if (s.down && !s.dragging && movedFar) {
    return { state: { down: true, dragging: true }, events: ['start', 'move'] };
  }
  return { state: s, events: s.dragging ? ['move'] : [] };
}

// The pointer left the window. With no button held the press is over, so a drag ends here.
export function dragOnLeave(s: PointerState, buttons: number): { state: PointerState; events: DragEvent[] } {
  if ((buttons & 1) === 0) return { state: IDLE, events: s.dragging ? ['end'] : [] };
  return { state: s, events: [] };
}
