import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const summaryKey = (sessionId: string, workStart: number): string => `${sessionId}:${workStart}`;

export class SummaryCache {
  private map: Record<string, string> = {};

  constructor(private file: string) {
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8')) as unknown;
      if (raw && typeof raw === 'object') {
        for (const [k, v] of Object.entries(raw)) if (typeof v === 'string') this.map[k] = v;
      }
    } catch { /* start empty */ }
  }

  get(key: string): string | undefined {
    return this.map[key];
  }

  set(key: string, text: string): void {
    this.map[key] = text;
    const keys = Object.keys(this.map);
    for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete this.map[k]; // keep the newest 200
    // Persisting is best effort: a failed write keeps the in-memory value and never throws.
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(this.file, JSON.stringify(this.map));
    } catch { /* unwritable cache path; keep the value in memory */ }
  }
}
