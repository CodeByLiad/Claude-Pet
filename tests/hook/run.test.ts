import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { writeRecord } from '../../src/hook/store';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runHook, type HookDeps } from '../../src/hook/run';
import { sessionsDir } from '../../src/shared/paths';

let home: string;
let deps: HookDeps;
const file = (id = 's1') => join(sessionsDir(home), `${id}.json`);
const read = (id = 's1') => JSON.parse(readFileSync(file(id), 'utf8'));
const ev = (o: object) => JSON.stringify({ session_id: 's1', cwd: '/repo', transcript_path: '/t.jsonl', ...o });

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'pet-hook-'));
  deps = {
    home, now: 1000, env: {}, startPid: 500, platform: 'win32',
    readProcs: vi.fn(() => [{ pid: 500, ppid: 400, name: 'bash.exe' }, { pid: 400, ppid: 300, name: 'claude.exe' }, { pid: 300, ppid: 1, name: 'pwsh.exe' }]),
    gitInfo: vi.fn(() => ({ project: 'pet', branch: 'main' })),
    launch: vi.fn(),
  };
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe('runHook', () => {
  it('records Ready on SessionStart and launches the pet', () => {
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    expect(read()).toMatchObject({ state: 'ready', project: 'pet', branch: 'main', pidChain: [500, 400, 300], claudePid: 400, transcriptPath: '/t.jsonl' });
    expect(deps.launch).toHaveBeenCalledWith(home);
  });
  it('records the tool on PreToolUse', () => {
    runHook(ev({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: '/repo/a.ts' } }), deps);
    expect(read()).toMatchObject({ state: 'working', tool: 'Edit', detail: 'a.ts' });
  });
  it('records Needs you for a permission prompt and ignores idle prompts', () => {
    runHook(ev({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git push' } }), deps);
    runHook(ev({ hook_event_name: 'Notification', notification_type: 'permission_prompt' }), { ...deps, now: 2000 });
    expect(read()).toMatchObject({ state: 'waiting', request: 'Allow Bash: git push?' });
    runHook(ev({ hook_event_name: 'Notification', notification_type: 'idle_prompt' }), { ...deps, now: 3000 });
    expect(read()).toMatchObject({ state: 'waiting', updated: 2000 });
  });
  it('reads the process table only once per session apart from SessionStart', () => {
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    runHook(ev({ hook_event_name: 'UserPromptSubmit' }), deps);
    runHook(ev({ hook_event_name: 'Stop' }), deps);
    expect(deps.readProcs).toHaveBeenCalledTimes(1);
    expect(read()).toMatchObject({ state: 'done', pidChain: [500, 400, 300] });
  });
  it('re-reads the process table on a resumed SessionStart', () => {
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    deps.readProcs = vi.fn(() => [{ pid: 900, ppid: 800, name: 'bash.exe' }, { pid: 800, ppid: 1, name: 'claude.exe' }]);
    runHook(ev({ hook_event_name: 'SessionStart' }), { ...deps, startPid: 900 });
    expect(deps.readProcs).toHaveBeenCalledTimes(1);
    expect(read()).toMatchObject({ pidChain: [900, 800], claudePid: 800 });
  });
  it('survives non-string cwd, transcript_path, tool_name and message', () => {
    runHook(ev({ hook_event_name: 'SessionStart', cwd: 42, transcript_path: {} }), deps);
    expect(read()).toMatchObject({ state: 'ready', cwd: '', transcriptPath: '' });
    runHook(ev({ hook_event_name: 'PreToolUse', cwd: 42, tool_name: 7 }), deps);
    runHook(ev({ hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 5 }), deps);
    expect(read().state).toBe('waiting');
  });
  it('deletes the session file on SessionEnd', () => {
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    runHook(ev({ hook_event_name: 'SessionEnd' }), deps);
    expect(existsSync(file())).toBe(false);
  });
  it('does nothing for the pet\'s own summary calls', () => {
    runHook(ev({ hook_event_name: 'SessionStart' }), { ...deps, env: { CLAUDE_PET_INTERNAL: '1' } });
    expect(existsSync(file())).toBe(false);
    expect(deps.launch).not.toHaveBeenCalled();
  });
  it('sanitises the session id and survives bad input', () => {
    runHook(JSON.stringify({ hook_event_name: 'SessionStart', session_id: '../../evil' }), deps);
    expect(existsSync(file('evil'))).toBe(true);
    expect(() => runHook('not json', deps)).not.toThrow();
    expect(() => runHook('{}', deps)).not.toThrow();
  });
  it('keeps working when the process table or git fails', () => {
    deps.readProcs = vi.fn(() => { throw new Error('boom'); });
    deps.gitInfo = vi.fn(() => { throw new Error('boom'); });
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    expect(read()).toMatchObject({ state: 'ready', pidChain: [], claudePid: null, project: 'repo', branch: '' });
  });
});

describe('writeRecord', () => {
  it('removes the tmp file when the rename fails', async () => {
    const { mkdirSync, readdirSync } = await import('node:fs');
    const { writeRecord } = await import('../../src/hook/store');
    const dir = sessionsDir(home);
    mkdirSync(join(dir, 'x.json', 'child'), { recursive: true }); // target is a non-empty dir
    const rec = { sessionId: 'x' } as never;
    expect(() => writeRecord(dir, rec)).toThrow();
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });
});

describe('runHook SessionStart ordering', () => {
  it('writes a minimal record and launches before reading processes and git', () => {
    const order: string[] = [];
    const snap: Record<string, unknown>[] = [];
    deps.launch = vi.fn(() => { order.push('launch'); });
    deps.readProcs = vi.fn(() => { order.push('procs'); snap.push(read()); return [{ pid: 500, ppid: 400, name: 'bash.exe' }, { pid: 400, ppid: 1, name: 'claude.exe' }]; });
    deps.gitInfo = vi.fn(() => { order.push('git'); return { project: 'pet', branch: 'main' }; });
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    expect(order).toEqual(['launch', 'procs', 'git']);
    expect(snap[0]).toMatchObject({ state: 'ready', pidChain: [], claudePid: null });
    expect(read()).toMatchObject({ pidChain: [500, 400], claudePid: 400, project: 'pet', branch: 'main' });
  });
  it('keeps the previous pid values in the first write of a resumed SessionStart', () => {
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    let first: Record<string, unknown> = {};
    deps.readProcs = vi.fn(() => { first = read(); throw new Error('slow'); });
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    expect(first).toMatchObject({ pidChain: [500, 400, 300], claudePid: 400 });
  });
});

describe('runHook SessionStart races and retries', () => {
  const procs = () => [{ pid: 500, ppid: 400, name: 'bash.exe' }, { pid: 400, ppid: 1, name: 'claude.exe' }];
  it('does not clobber a newer event that lands during the slow lookups', () => {
    deps.readProcs = vi.fn(() => {
      const cur = read();
      writeRecord(sessionsDir(home), { ...cur, state: 'working', tool: 'Edit', detail: 'a.ts', since: 1500, workStart: 1500, updated: 1500 });
      return procs();
    });
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    expect(read()).toMatchObject({ state: 'working', tool: 'Edit', detail: 'a.ts', since: 1500, workStart: 1500, pidChain: [500, 400], claudePid: 400, project: 'pet', branch: 'main' });
  });
  it('does not overwrite pids a newer event already filled with emptier values', () => {
    deps.readProcs = vi.fn(() => {
      writeRecord(sessionsDir(home), { ...read(), pidChain: [9, 8], claudePid: 8 });
      throw new Error('slow');
    });
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    expect(read()).toMatchObject({ pidChain: [9, 8], claudePid: 8 });
  });
  it('does not recreate the record when SessionEnd lands during the slow lookups', () => {
    deps.readProcs = vi.fn(() => { runHook(ev({ hook_event_name: 'SessionEnd' }), deps); return procs(); });
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    expect(existsSync(file())).toBe(false);
  });
  it('keeps previous pid values when the lookup fails on a resumed SessionStart', () => {
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    deps.readProcs = vi.fn(() => { throw new Error('boom'); });
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    expect(read()).toMatchObject({ pidChain: [500, 400, 300], claudePid: 400 });
  });
  it('retries the process table once on a later event when no pids are known', () => {
    deps.readProcs = vi.fn(() => { throw new Error('boom'); });
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    expect(read()).toMatchObject({ pidChain: [], claudePid: null });
    deps.readProcs = vi.fn(procs);
    runHook(ev({ hook_event_name: 'UserPromptSubmit' }), deps);
    expect(deps.readProcs).toHaveBeenCalledTimes(1);
    expect(read()).toMatchObject({ pidChain: [500, 400], claudePid: 400 });
    runHook(ev({ hook_event_name: 'Stop' }), deps);
    expect(deps.readProcs).toHaveBeenCalledTimes(1);
  });
  it('still launches when the first quick write throws', () => {
    const { mkdirSync } = require('node:fs');
    mkdirSync(join(sessionsDir(home), 's1.json', 'child'), { recursive: true });
    expect(() => runHook(ev({ hook_event_name: 'SessionStart' }), deps)).not.toThrow();
    expect(deps.launch).toHaveBeenCalledWith(home);
  });
});
