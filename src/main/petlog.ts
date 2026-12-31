import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';

const REPEAT_MS = 60_000;

/** A small event log for finding out why the pet disappeared. Holds no session content. Never throws. */
export class PetLog {
  private lastAt = new Map<string, number>();

  constructor(private file: string, private maxBytes = 64 * 1024) {}

  write(event: string, now = Date.now()): void {
    const last = this.lastAt.get(event);
    if (last !== undefined && now - last < REPEAT_MS) return;
    this.lastAt.set(event, now);
    try {
      appendFileSync(this.file, `${new Date(now).toISOString()} ${event}\n`);
      if (statSync(this.file).size > this.maxBytes) this.shrink();
    } catch { /* logging is best effort */ }
  }

  // Keeps the newest half, starting at a whole line.
  private shrink(): void {
    const tail = readFileSync(this.file).subarray(-Math.floor(this.maxBytes / 2)).toString('utf8');
    writeFileSync(this.file, tail.slice(tail.indexOf('\n') + 1));
  }
}
