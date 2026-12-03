// Transcript reads can fail transiently (the file is being written, or is locked). A failed read is retried on
// later refreshes until READ_WINDOW_MS has passed since the key's first attempt, then given up. A success is
// returned as is, and the caller caches it. Only a null from runSummary itself marks a key as failed, and that
// is handled elsewhere.
export const READ_WINDOW_MS = 30_000;

// The refresh timer ticks once a second. Two attempts on one key closer than this belong to the same refresh
// (doneText and ensureSummaries both ask for the same key), so the second one does not read again.
export const MIN_READ_GAP_MS = 500;

export class ReadRetries {
  private first = new Map<string, number>();
  private last = new Map<string, number>();
  private now: () => number;

  // `now` is injected so tests can drive the window with a fake clock.
  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  // Runs `read` while the key is inside its window and has not been read in this refresh. Null and empty results
  // count as failures. Returns null without reading when the read is refused.
  attempt<T>(key: string, read: () => T | null | undefined | ''): T | null {
    const t = this.now();
    const first = this.first.get(key);
    if (first === undefined) this.first.set(key, t);
    else if (t - first > READ_WINDOW_MS) return null;
    const last = this.last.get(key);
    if (last !== undefined && t >= last && t - last < MIN_READ_GAP_MS) return null;
    this.last.set(key, t);
    const value = read();
    return value ? value : null;
  }
}
