import { describe, expect, it } from 'vitest';
import { DONE_FRESH_MS, STALE_MS, effectiveState, isStale, pickMostUrgent } from '../../src/shared/urgency';
import type { SessionRecord } from '../../src/shared/types';

const rec = (id: string, over: Partial<SessionRecord>): SessionRecord => ({
  version: 1, sessionId: id, state: 'ready', since: 0, workStart: 0, updated: 0, tool: '', detail: '', request: '',
  cwd: '', project: id, branch: '', transcriptPath: '', pidChain: [], claudePid: null, ...over,
});
const now = 1_000_000_000;

describe('effectiveState', () => {
  it('keeps a fresh, unseen Done', () => {
    expect(effectiveState(rec('a', { state: 'done', since: now - 1000 }), now, {})).toBe('done');
  });
  it('turns Done into Ready after 10 minutes', () => {
    expect(effectiveState(rec('a', { state: 'done', since: now - DONE_FRESH_MS - 1 }), now, {})).toBe('ready');
  });
  it('turns Done into Ready once the user jumped to it', () => {
    expect(effectiveState(rec('a', { state: 'done', since: now - 1000 }), now, { a: now - 500 })).toBe('ready');
    expect(effectiveState(rec('a', { state: 'done', since: now - 1000 }), now, { a: now - 2000 })).toBe('done');
  });
  it('leaves other states alone', () => {
    expect(effectiveState(rec('a', { state: 'waiting' }), now, { a: now })).toBe('waiting');
  });
});

describe('isStale', () => {
  it('drops sessions not updated for 24 hours', () => {
    expect(isStale(rec('a', { updated: now - STALE_MS - 1 }), now, () => true)).toBe(true);
    expect(isStale(rec('a', { updated: now - 1000 }), now, () => true)).toBe(false);
  });
  it('drops sessions whose Claude process is gone, but only if one was recorded', () => {
    expect(isStale(rec('a', { updated: now, claudePid: 42 }), now, () => false)).toBe(true);
    expect(isStale(rec('a', { updated: now, claudePid: null }), now, () => false)).toBe(false);
  });
});

describe('pickMostUrgent', () => {
  it('returns null for no sessions', () => {
    expect(pickMostUrgent([], now, {})).toBeNull();
  });
  it('orders Needs you > Done > Working > Ready', () => {
    const list = [
      rec('r', { state: 'ready', updated: now }),
      rec('w', { state: 'working', updated: now }),
      rec('d', { state: 'done', since: now - 1000, updated: now - 1000 }),
      rec('n', { state: 'waiting', updated: now - 5000 }),
    ];
    expect(pickMostUrgent(list, now, {})?.sessionId).toBe('n');
    expect(pickMostUrgent(list.slice(0, 3), now, {})?.sessionId).toBe('d');
    expect(pickMostUrgent(list.slice(0, 2), now, {})?.sessionId).toBe('w');
  });
  it('ranks a seen Done as Ready', () => {
    const list = [rec('w', { state: 'working', updated: now - 9000 }), rec('d', { state: 'done', since: now - 1000, updated: now })];
    expect(pickMostUrgent(list, now, { d: now })?.sessionId).toBe('w');
  });
  it('breaks ties by most recently updated', () => {
    const list = [rec('a', { state: 'working', updated: now - 10 }), rec('b', { state: 'working', updated: now })];
    expect(pickMostUrgent(list, now, {})?.sessionId).toBe('b');
  });
});
