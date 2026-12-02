// One pending timer for "Hide for 1 hour". Starting again replaces the old timer, and clear() cancels it
// when the window is shown early (for example on second-instance).
export class HideTimer {
  private handle: ReturnType<typeof setTimeout> | null = null;

  constructor(private ms = 60 * 60_000) {}

  get pending(): boolean {
    return this.handle !== null;
  }

  start(onFire: () => void): void {
    this.clear();
    this.handle = setTimeout(() => {
      this.handle = null;
      onFire();
    }, this.ms);
  }

  clear(): void {
    if (this.handle !== null) clearTimeout(this.handle);
    this.handle = null;
  }
}
