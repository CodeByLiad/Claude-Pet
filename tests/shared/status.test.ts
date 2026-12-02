import { describe, expect, it } from 'vitest';
import { SPINNER_VERBS, actionText, buildView, formatDuration, sessionLabel, stateLabel, truncate } from '../../src/shared/status';
import type { SessionRecord } from '../../src/shared/types';

const rec = (over: Partial<SessionRecord>): SessionRecord => ({
  version: 1, sessionId: 's', state: 'ready', since: 0, workStart: 0, updated: 0, tool: '', detail: '', request: '',
  cwd: '', project: 'pet', branch: 'main', transcriptPath: '', pidChain: [], claudePid: null, ...over,
});

describe('formatDuration', () => {
  it('formats seconds, minutes and hours', () => {
    expect(formatDuration(-5)).toBe('0s');
    expect(formatDuration(42_000)).toBe('42s');
    expect(formatDuration(134_000)).toBe('2m 14s');
    expect(formatDuration(3_725_000)).toBe('1h 2m');
  });
});

describe('actionText', () => {
  it('describes the tool with its detail', () => {
    expect(actionText('Edit', 'main.ts')).toBe('Editing main.ts');
    expect(actionText('Read', 'a.md')).toBe('Reading a.md');
    expect(actionText('Bash', 'npm test')).toBe('Running npm test');
    expect(actionText('Grep', 'TODO')).toBe('Searching for TODO');
    expect(actionText('WebFetch', 'x.com')).toBe('Browsing x.com');
    expect(actionText('Agent', 'Find callers')).toBe('Subagent: Find callers');
  });
  it('falls back to a generic label', () => {
    expect(actionText('', '')).toBe('Thinking');
    expect(actionText('Edit', '')).toBe('Editing files');
    expect(actionText('mcp__x__y', '')).toBe('Using a tool');
    expect(actionText('Custom', '')).toBe('Custom');
  });
});

describe('truncate', () => {
  it('cuts with an ellipsis', () => {
    expect(truncate('hello', 10)).toBe('hello');
    expect(truncate('hello world', 6)).toBe('hello…');
  });
});

describe('buildView', () => {
  const now = 1_000_000;
  it('shows Ready when there is no session', () => {
    expect(buildView(null, 'ready', now, 0, null)).toEqual({ mood: 'ready', title: 'Ready', detail: 'Waiting for your prompt', full: 'Ready · Waiting for your prompt', since: 0, sessionCount: 0, project: '' });
  });
  it('shows a spinner verb, the action and the elapsed time while working', () => {
    const v = buildView(rec({ state: 'working', since: now - 1000, workStart: now - 134_000, tool: 'Edit', detail: 'main.ts' }), 'working', now, 2, null);
    expect(SPINNER_VERBS).toContain(v.title);
    expect(v.detail).toBe('Editing main.ts · 2m 14s');
    expect(v.mood).toBe('working');
    expect(v.since).toBe(now - 1000);
    expect(v.sessionCount).toBe(2);
    expect(v.full).toBe(`${v.title} · Editing main.ts · 2m 14s\npet · main`);
  });
  it('shows the request when Claude needs you', () => {
    const v = buildView(rec({ state: 'waiting', request: 'Allow Bash: git push?' }), 'waiting', now, 1, null);
    expect(v).toMatchObject({ mood: 'waiting', title: 'Needs you', detail: 'Allow Bash: git push?' });
  });
  it('shows the summary when done, else All finished', () => {
    expect(buildView(rec({ state: 'done' }), 'done', now, 1, 'Fixed login bug').detail).toBe('Fixed login bug');
    expect(buildView(rec({ state: 'done' }), 'done', now, 1, null).detail).toBe('All finished');
  });
  it('carries the shown session project name', () => {
    expect(buildView(rec({ project: 'Claude Code Pet' }), 'working', now, 1, null).project).toBe('Claude Code Pet');
    expect(buildView(rec({ project: '' }), 'ready', now, 1, null).project).toBe('');
  });
  it('shows an expired Done as Ready', () => {
    expect(buildView(rec({ state: 'done' }), 'ready', now, 1, 'x')).toMatchObject({ mood: 'ready', title: 'Ready' });
  });
});

describe('labels', () => {
  it('names states and sessions for the menu', () => {
    expect(stateLabel('waiting')).toBe('Needs you');
    expect(sessionLabel(rec({}), 'working')).toBe('pet · main · Working');
    expect(sessionLabel(rec({ project: '', branch: '' }), 'done')).toBe('Session · Done');
  });
});
