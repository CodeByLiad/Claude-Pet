// Allows at most one job in flight per key. The key is released when the job settles, even on rejection.
export class SingleFlight {
  private keys = new Set<string>();

  busy(key: string): boolean {
    return this.keys.has(key);
  }

  // Returns false without running the job when the key is already in flight.
  start(key: string, job: () => Promise<unknown>): boolean {
    if (this.keys.has(key)) return false;
    this.keys.add(key);
    const release = () => { this.keys.delete(key); };
    let p: Promise<unknown>;
    try {
      p = Promise.resolve(job());
    } catch {
      release();
      return true;
    }
    p.then(release, release);
    return true;
  }
}
