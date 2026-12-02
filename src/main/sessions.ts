import { mkdirSync, readFileSync, readdirSync, watch, type FSWatcher } from 'node:fs';
import { join } from 'node:path';
import { isSessionRecord } from '../shared/session';
import type { SessionRecord } from '../shared/types';

export function loadSessions(dir: string): SessionRecord[] {
  let names: string[];
  try { names = readdirSync(dir); } catch { return []; }
  const out: SessionRecord[] = [];
  for (const name of names.filter((n) => n.endsWith('.json')).sort()) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      if (isSessionRecord(parsed)) out.push(parsed);
    } catch { /* partially written or invalid: skip */ }
  }
  return out;
}

export class SessionWatcher {
  private watcher: FSWatcher | null = null;
  private timer: NodeJS.Timeout | null = null;
  private debounce: NodeJS.Timeout | null = null;
  private last = '';

  constructor(private dir: string, private onChange: (sessions: SessionRecord[]) => void, private pollMs = 2000) {}

  start(): void {
    mkdirSync(this.dir, { recursive: true });
    this.check(true);
    try {
      this.watcher = watch(this.dir, () => {
        if (this.debounce) clearTimeout(this.debounce);
        this.debounce = setTimeout(() => this.check(false), 100);
      });
    } catch { this.watcher = null; }
    this.timer = setInterval(() => this.check(false), this.pollMs);
  }

  stop(): void {
    this.watcher?.close();
    if (this.timer) clearInterval(this.timer);
    if (this.debounce) clearTimeout(this.debounce);
    this.watcher = null;
    this.timer = null;
  }

  private check(force: boolean): void {
    const list = loadSessions(this.dir);
    const sig = JSON.stringify(list);
    if (!force && sig === this.last) return;
    this.last = sig;
    this.onChange(list);
  }
}
