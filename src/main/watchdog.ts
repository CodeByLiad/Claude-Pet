export type HealAction = 'none' | 'repaint' | 'reload';

// Notices when the pet window stops drawing. The renderer sends a heartbeat from its animation loop;
// when it goes quiet for staleMs, ask for a repaint first, then (still quiet) a page reload, at most
// once per reloadGapMs. While the pet is inactive (hidden or the screen is locked) nothing is expected,
// so the clock restarts.
export class PaintWatchdog {
  private last: number;
  private repaintedAt: number | null = null;
  private reloadedAt = Number.NEGATIVE_INFINITY;

  constructor(now: number, private staleMs = 10_000, private reloadGapMs = 60_000) {
    this.last = now;
  }

  beat(now: number): void {
    this.last = now;
    this.repaintedAt = null;
  }

  check(now: number, active: boolean): HealAction {
    if (!active) {
      this.beat(now);
      return 'none';
    }
    if (now - this.last < this.staleMs) return 'none';
    if (this.repaintedAt === null) {
      this.repaintedAt = now;
      return 'repaint';
    }
    if (now - this.repaintedAt < this.staleMs) return 'none';
    if (now - this.reloadedAt < this.reloadGapMs) return 'none';
    this.reloadedAt = now;
    this.beat(now);
    return 'reload';
  }
}
