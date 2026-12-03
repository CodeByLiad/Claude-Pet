import { isFinitePoint, type Point } from './guards';
import { clampCard, type Rect } from './settings';

export interface DragDeps {
  cursor: () => Point;
  position: () => Point;
  move: (x: number, y: number) => void;
  saved: (p: Point) => void;
  // Work area of the display nearest the given point (the cursor during a drag).
  workArea: (at: Point) => Rect;
  // The card's current rect in window coordinates, as last reported by the renderer.
  card: () => Rect;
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
    // Every move keeps the visible card inside the work area of the display under the cursor.
    const p = clampCard({ x: c.x - this.offset.x, y: c.y - this.offset.y }, this.deps.workArea(c), this.deps.card());
    this.deps.move(p.x, p.y);
  }

  end(): void {
    if (!this.active) return;
    this.active = false;
    const p = this.deps.position();
    if (!isFinitePoint(p)) return;
    const c = this.deps.cursor();
    this.deps.saved(clampCard(p, this.deps.workArea(isFinitePoint(c) ? c : p), this.deps.card()));
  }
}
