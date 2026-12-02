// Transcript reads can fail transiently (the file is being written, or is locked). A failed read is retried on
// later refreshes, up to MAX_READ_ATTEMPTS per key, then given up. A success is returned as is, and the caller
// caches it. Only a null from runSummary itself marks a key as failed, and that is handled elsewhere.
export const MAX_READ_ATTEMPTS = 5;

export class ReadRetries {
  private failures = new Map<string, number>();

  // Runs `read` while the key still has attempts left. Null and empty results count as failures.
  attempt<T>(key: string, read: () => T | null | undefined | ''): T | null {
    if ((this.failures.get(key) ?? 0) >= MAX_READ_ATTEMPTS) return null;
    const value = read();
    if (value) return value;
    this.failures.set(key, (this.failures.get(key) ?? 0) + 1);
    return null;
  }
}
