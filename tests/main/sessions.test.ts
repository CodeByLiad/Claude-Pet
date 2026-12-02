import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SessionWatcher, loadSessions } from '../../src/main/sessions';
import type { SessionRecord } from '../../src/shared/types';

let dir: string;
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
});
