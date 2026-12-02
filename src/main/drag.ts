import { isFinitePoint, type Point } from './guards';

export const DRAG_IDLE_MS = 1000;

export interface DragDeps {
  cursor: () => Point;
  position: () => Point;
  move: (x: number, y: number) => void;
  saved: (p: Point) => void;
}

// Ends a drag on drag-end, or when no move arrives for DRAG_IDLE_MS (mouse released outside the window).
export class DragController {
  active = false;
  private offset: Point = { x: 0, y: 0 };
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private deps: DragDeps, private idleMs = DRAG_IDLE_MS) {}

  start(): void {
    const c = this.deps.cursor();
    const p = this.deps.position();
    if (!isFinitePoint(c) || !isFinitePoint(p)) return;
    this.offset = { x: c.x - p.x, y: c.y - p.y };
    this.active = true;
    this.arm();
  }

  move(): void {
    if (!this.active) return;
    const c = this.deps.cursor();
    if (!isFinitePoint(c)) return;
    this.deps.move(c.x - this.offset.x, c.y - this.offset.y);
    this.arm();
  }

  end(): void {
    if (!this.active) return;
    this.active = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const p = this.deps.position();
    if (isFinitePoint(p)) this.deps.saved(p);
  }

  private arm(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.end(), this.idleMs);
  }
}
