import { readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60_000;
const TMP_MAX_AGE_MS = 60 * 60_000;

function prune(dir: string, now: number, maxAge: (name: string) => number | null): void {
  let names: string[];
  try { names = readdirSync(dir); } catch { return; }
  for (const name of names) {
    const max = maxAge(name);
    if (max === null) continue;
    const file = join(dir, name);
    try { if (now - statSync(file).mtimeMs > max) rmSync(file); } catch { /* gone or locked: next time */ }
  }
}

/**
 * Removes what killed sessions leave behind: temp files that were never renamed, and records of sessions
 * that never sent SessionEnd. The pet ignores records after a day; a resumed session writes a new one.
 */
export function pruneOldFiles(petDir: string, now: number): void {
  const tmp = (name: string): number | null => (name.endsWith('.tmp') ? TMP_MAX_AGE_MS : null);
  prune(petDir, now, tmp);
  prune(join(petDir, 'sessions'), now, (name) => (name.endsWith('.json') ? SESSION_MAX_AGE_MS : tmp(name)));
}
