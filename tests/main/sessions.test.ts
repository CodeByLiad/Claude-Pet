import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, type FSWatcher } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SessionWatcher, loadSessions } from '../../src/main/sessions';
import type { SessionRecord } from '../../src/shared/types';

let dir: string;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rec = (id: string): SessionRecord => ({
  version: 1, sessionId: id, state: 'working', since: 1, workStart: 1, updated: 1, tool: '', detail: '', request: '',
  cwd: '', project: 'p', branch: '', transcriptPath: '', pidChain: [], claudePid: null,
});

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pet-sessions-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('loadSessions', () => {
  it('loads valid records and skips junk', () => {
    writeFileSync(join(dir, 'a.json'), JSON.stringify(rec('a')));
    writeFileSync(join(dir, 'b.json'), '{broken');
    writeFileSync(join(dir, 'c.json'), JSON.stringify({ version: 2 }));
    writeFileSync(join(dir, 'd.json.123.tmp'), JSON.stringify(rec('d')));
    expect(loadSessions(dir).map((s) => s.sessionId)).toEqual(['a']);
  });
  it('returns nothing for a missing folder', () => {
    expect(loadSessions(join(dir, 'nope'))).toEqual([]);
  });
});

describe('SessionWatcher', () => {
  it('reports the initial list and later changes', async () => {
    const calls: string[][] = [];
    const w = new SessionWatcher(dir, (list) => calls.push(list.map((s) => s.sessionId)), 200);
    w.start();
    expect(calls).toEqual([[]]);
    writeFileSync(join(dir, 'a.json'), JSON.stringify(rec('a')));
    await new Promise((r) => setTimeout(r, 600));
    w.stop();
    expect(calls.at(-1)).toEqual(['a']);
    expect(calls).toHaveLength(2);
  });

  it('does not re-fire onChange when the contents are identical', async () => {
    writeFileSync(join(dir, 'a.json'), JSON.stringify(rec('a')));
    const calls: string[][] = [];
    const w = new SessionWatcher(dir, (list) => calls.push(list.map((s) => s.sessionId)), 200);
    w.start();
    expect(calls).toHaveLength(1);
    writeFileSync(join(dir, 'a.json'), JSON.stringify(rec('a')));
    await wait(600);
    w.stop();
    expect(calls).toHaveLength(1);
  });

  it('stops calling back after stop()', async () => {
    const calls: string[][] = [];
    const w = new SessionWatcher(dir, (list) => calls.push(list.map((s) => s.sessionId)), 50);
    w.start();
    w.stop();
    const before = calls.length;
    writeFileSync(join(dir, 'a.json'), JSON.stringify(rec('a')));
    await wait(300);
    expect(calls).toHaveLength(before);
  });

  it('does not throw from start() when the folder cannot be created, and picks it up later', async () => {
    const blocker = join(dir, 'blocker');
    writeFileSync(blocker, 'not a folder');
    const calls: string[][] = [];
    const w = new SessionWatcher(join(blocker, 'sessions'), (list) => calls.push(list.map((s) => s.sessionId)), 100);
    expect(() => w.start()).not.toThrow();
    rmSync(blocker, { force: true });
    mkdirSync(join(blocker, 'sessions'), { recursive: true });
    writeFileSync(join(blocker, 'sessions', 'a.json'), JSON.stringify(rec('a')));
    await wait(400);
    w.stop();
    expect(calls.at(-1)).toEqual(['a']);
  });

  it('survives an error from the fs.watch handle and keeps polling', async () => {
    const calls: string[][] = [];
    const w = new SessionWatcher(dir, (list) => calls.push(list.map((s) => s.sessionId)), 100);
    w.start();
    const handle = (w as unknown as { watcher: FSWatcher | null }).watcher;
    expect(handle).not.toBeNull();
    expect(() => handle!.emit('error', new Error('folder gone'))).not.toThrow();
    expect((w as unknown as { watcher: FSWatcher | null }).watcher).toBeNull();
    writeFileSync(join(dir, 'a.json'), JSON.stringify(rec('a')));
    await wait(400);
    w.stop();
    expect(calls.at(-1)).toEqual(['a']);
  });

  it('ignores a second start() so no watcher or timer is leaked', async () => {
    const calls: string[][] = [];
    const w = new SessionWatcher(dir, (list) => calls.push(list.map((s) => s.sessionId)), 50);
    w.start();
    w.start();
    expect(calls).toHaveLength(1);
    w.stop();
    const before = calls.length;
    writeFileSync(join(dir, 'a.json'), JSON.stringify(rec('a')));
    await wait(300);
    expect(calls).toHaveLength(before);
  });
});
