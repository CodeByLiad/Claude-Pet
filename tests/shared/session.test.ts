import { describe, expect, it } from 'vitest';
import { buildRequest, describeTool, isSessionRecord, nextRecord, stateForEvent } from '../../src/shared/session';
import type { SessionContext, SessionRecord } from '../../src/shared/types';

const ctx: SessionContext = { project: 'pet', branch: 'main', pidChain: [10, 20], claudePid: 20 };

describe('stateForEvent', () => {
  it('maps Claude Code events to pet states', () => {
    expect(stateForEvent('SessionStart', {})).toBe('ready');
    expect(stateForEvent('UserPromptSubmit', {})).toBe('working');
    expect(stateForEvent('PreToolUse', {})).toBe('working');
    expect(stateForEvent('PostToolUse', {})).toBe('working');
    expect(stateForEvent('Stop', {})).toBe('done');
    expect(stateForEvent('SessionEnd', {})).toBe('end');
    expect(stateForEvent('Whatever', {})).toBeNull();
  });
  it('treats only permission notifications as Needs you', () => {
    expect(stateForEvent('Notification', { notification_type: 'permission_prompt' })).toBe('waiting');
    expect(stateForEvent('Notification', { message: 'Claude needs your permission to use Bash' })).toBe('waiting');
    expect(stateForEvent('Notification', { notification_type: 'idle_prompt', message: 'Claude is waiting for your input' })).toBeNull();
  });
});

describe('describeTool', () => {
  it('shows the file name for file tools, on any OS', () => {
    expect(describeTool('Edit', { file_path: 'C:\\code\\pet\\src\\main.ts' })).toBe('main.ts');
    expect(describeTool('Read', { file_path: '/repo/README.md' })).toBe('README.md');
  });
  it('prefers the Bash description, else the first command line', () => {
    expect(describeTool('Bash', { command: 'npm test', description: 'Run tests' })).toBe('Run tests');
    expect(describeTool('Bash', { command: 'git status\ngit log' })).toBe('git status');
  });
  it('covers search, web and agents, and caps length at 60', () => {
    expect(describeTool('Grep', { pattern: 'TODO' })).toBe('TODO');
    expect(describeTool('WebFetch', { url: 'https://docs.anthropic.com/x' })).toBe('docs.anthropic.com');
    expect(describeTool('Agent', { description: 'Find callers' })).toBe('Find callers');
    expect(describeTool('Bash', { command: 'x'.repeat(100) })).toHaveLength(60);
    expect(describeTool('Unknown', {})).toBe('');
  });
});

describe('buildRequest', () => {
  it('names the tool and detail when known', () => {
    expect(buildRequest('Bash', 'git push', 'msg')).toBe('Allow Bash: git push?');
    expect(buildRequest('Write', '', 'msg')).toBe('Allow Write?');
    expect(buildRequest('', '', 'Claude needs your permission')).toBe('Claude needs your permission');
    expect(buildRequest('', '', undefined)).toBe('Claude needs your input');
  });
});

describe('nextRecord', () => {
  const base = (over: Partial<SessionRecord>): SessionRecord => ({
    version: 1, sessionId: 's1', state: 'ready', since: 0, workStart: 0, updated: 0, tool: '', detail: '', request: '',
    cwd: '/repo', project: 'pet', branch: 'main', transcriptPath: '/t.jsonl', pidChain: [10, 20], claudePid: 20, ...over,
  });

  it('starts a new task on a prompt after Ready or Done', () => {
    const r = nextRecord(base({ state: 'done', since: 50, workStart: 10 }), 's1', 'working', { hook_event_name: 'UserPromptSubmit' }, 100, ctx);
    expect(r).toMatchObject({ state: 'working', since: 100, workStart: 100, tool: '', detail: '' });
  });
  it('keeps the task start and state start while working', () => {
    const r = nextRecord(base({ state: 'working', since: 60, workStart: 40 }), 's1', 'working',
      { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: '/a/b.ts' } }, 100, ctx);
    expect(r).toMatchObject({ since: 60, workStart: 40, tool: 'Edit', detail: 'b.ts', updated: 100 });
  });
  it('keeps the task start through Needs you and into Done', () => {
    const w = nextRecord(base({ state: 'working', since: 60, workStart: 40, tool: 'Bash', detail: 'git push' }), 's1', 'waiting',
      { hook_event_name: 'Notification', notification_type: 'permission_prompt' }, 100, ctx);
    expect(w).toMatchObject({ state: 'waiting', since: 100, workStart: 40, request: 'Allow Bash: git push?' });
    const d = nextRecord(w, 's1', 'done', { hook_event_name: 'Stop' }, 200, ctx);
    expect(d).toMatchObject({ state: 'done', since: 200, workStart: 40, request: '' });
  });
  it('PostToolUse keeps the current tool', () => {
    const r = nextRecord(base({ state: 'working', since: 60, workStart: 40, tool: 'Edit', detail: 'b.ts' }), 's1', 'working', { hook_event_name: 'PostToolUse' }, 100, ctx);
    expect(r).toMatchObject({ tool: 'Edit', detail: 'b.ts' });
  });
  it('fills paths and context from the input on a fresh session', () => {
    const r = nextRecord(null, 's1', 'ready', { hook_event_name: 'SessionStart', cwd: '/repo', transcript_path: '/t.jsonl' }, 5, ctx);
    expect(r).toEqual({
      version: 1, sessionId: 's1', state: 'ready', since: 5, workStart: 5, updated: 5, tool: '', detail: '', request: '',
      cwd: '/repo', project: 'pet', branch: 'main', transcriptPath: '/t.jsonl', pidChain: [10, 20], claudePid: 20,
    });
  });
});

describe('isSessionRecord', () => {
  it('accepts a full record and rejects junk', () => {
    const r = nextRecord(null, 's1', 'ready', {}, 5, ctx);
    expect(isSessionRecord(r)).toBe(true);
    expect(isSessionRecord({ ...r, state: 'sleeping' })).toBe(false);
    expect(isSessionRecord({ ...r, since: '5' })).toBe(false);
    expect(isSessionRecord(null)).toBe(false);
  });
});

describe('isSessionRecord pids', () => {
  const r = nextRecord(null, 's1', 'ready', {}, 5, ctx);
  it('requires positive safe integer pids', () => {
    expect(isSessionRecord({ ...r, claudePid: 0 })).toBe(false);
    expect(isSessionRecord({ ...r, claudePid: -4 })).toBe(false);
    expect(isSessionRecord({ ...r, claudePid: 1.5 })).toBe(false);
    expect(isSessionRecord({ ...r, claudePid: 7 })).toBe(true);
    expect(isSessionRecord({ ...r, claudePid: null })).toBe(true);
    expect(isSessionRecord({ ...r, pidChain: [3, 0] })).toBe(false);
    expect(isSessionRecord({ ...r, pidChain: ['3'] })).toBe(false);
    expect(isSessionRecord({ ...r, pidChain: [3, Number.MAX_SAFE_INTEGER + 2] })).toBe(false);
    expect(isSessionRecord({ ...r, pidChain: [3, 4] })).toBe(true);
  });
});
