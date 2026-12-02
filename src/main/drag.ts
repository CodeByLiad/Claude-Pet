import { isFinitePoint, type Point } from './guards';

export interface DragDeps {
  cursor: () => Point;
  position: () => Point;
  move: (x: number, y: number) => void;
  saved: (p: Point) => void;
}

// A drag lasts from drag-start to drag-end. The renderer sends drag-end on mouseup, and when a move arrives
// with the button already released (mouseup missed outside the window). There is no idle timeout: a pause
// while the button is held must not end the drag.
export class DragController {
  active = false;
  private offset: Point = { x: 0, y: 0 };

  constructor(private deps: DragDeps) {}

  start(): void {
    const c = this.deps.cursor();
    const p = this.deps.position();
    if (!isFinitePoint(c) || !isFinitePoint(p)) return;
    this.offset = { x: c.x - p.x, y: c.y - p.y };
    this.active = true;
  }

  move(): void {
    if (!this.active) return;
    const c = this.deps.cursor();
    if (!isFinitePoint(c)) return;
    this.deps.move(c.x - this.offset.x, c.y - this.offset.y);
  }

  end(): void {
    if (!this.active) return;
    this.active = false;
    const p = this.deps.position();
    if (isFinitePoint(p)) this.deps.saved(p);
  }
}
