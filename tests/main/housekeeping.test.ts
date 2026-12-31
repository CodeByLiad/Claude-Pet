import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pruneOldFiles } from '../../src/main/housekeeping';

const NOW = Date.UTC(2026, 11, 31);
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
let dir: string;

function file(path: string, ageMs: number): string {
  const f = join(dir, path);
  writeFileSync(f, '{}');
  const t = new Date(NOW - ageMs);
  utimesSync(f, t, t);
  return f;
}
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pet-prune-')); mkdirSync(join(dir, 'sessions')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('pruneOldFiles', () => {
  it('removes session files older than 7 days and keeps newer ones', () => {
    const old = file('sessions/old.json', 8 * DAY);
    const recent = file('sessions/recent.json', 6 * DAY);
    pruneOldFiles(dir, NOW);
    expect([existsSync(old), existsSync(recent)]).toEqual([false, true]);
  });

  it('removes abandoned temp files but not one that is being written', () => {
    const a = file('sessions/x.json.12.tmp', 2 * HOUR);
    const b = file('usage.json.34.tmp', 2 * HOUR);
    const fresh = file('sessions/y.json.56.tmp', 1000);
    pruneOldFiles(dir, NOW);
    expect([existsSync(a), existsSync(b), existsSync(fresh)]).toEqual([false, false, true]);
  });

  it('never touches the pet\'s own files, however old', () => {
    const keep = ['settings.json', 'statusline.json', 'app.json', 'hook.js', 'summaries.json', 'pet.pid', 'sessions/notes.txt'].map((n) => file(n, 400 * DAY));
    pruneOldFiles(dir, NOW);
    expect(keep.filter((f) => !existsSync(f))).toEqual([]);
  });

  it('does not throw when the folder is missing', () => {
    expect(() => pruneOldFiles(join(dir, 'nope'), NOW)).not.toThrow();
  });
});
