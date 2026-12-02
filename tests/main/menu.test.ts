import { describe, expect, it } from 'vitest';
import { MENU_MARGIN, MENU_W, buildMenuModel, menuHeight, menuPosition, validSessionId } from '../../src/main/menu';
import type { SessionRecord } from '../../src/shared/types';

const rec = (id: string, over: Partial<SessionRecord> = {}): SessionRecord => ({
  version: 1, sessionId: id, state: 'working', since: 0, workStart: 0, updated: 0, tool: '', detail: '', request: '',
  cwd: '', project: 'pet', branch: 'main', transcriptPath: '', pidChain: [], claudePid: null, ...over,
});

describe('menu geometry', () => {
  it('grows with the session count and always has one row', () => {
    expect(menuHeight(0)).toBe(menuHeight(1));
    expect(menuHeight(3) - menuHeight(2)).toBe(28);
  });
  it('is shown at the cursor when it fits', () => {
    const wa = { x: 0, y: 0, width: 1920, height: 1040 };
    expect(menuPosition({ x: 100, y: 100 }, { width: 300, height: 200 }, wa)).toEqual({ x: 100 - MENU_MARGIN, y: 100 - MENU_MARGIN });
  });
  it('is flipped and clamped to stay on screen', () => {
    const wa = { x: 0, y: 0, width: 1000, height: 800 };
    const size = { width: MENU_W, height: 300 };
    const p = menuPosition({ x: 990, y: 790 }, size, wa);
    expect(p.x + size.width).toBeLessThanOrEqual(1000);
    expect(p.y + size.height).toBeLessThanOrEqual(800);
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeGreaterThanOrEqual(0);
  });
});

describe('buildMenuModel', () => {
  it('lists sessions with state, marks the active one, and carries theme and summaries', () => {
    const live = [rec('a'), rec('b', { project: 'other', branch: '' })];
    const m = buildMenuModel(live, () => 'waiting', 'b', true, 'light');
    expect(m.theme).toBe('light');
    expect(m.summaries).toBe(true);
    expect(m.sessions).toEqual([
      { id: 'a', project: 'pet', branch: 'main', state: 'waiting', active: false },
      { id: 'b', project: 'other', branch: '', state: 'waiting', active: true },
    ]);
  });
  it('caps the session list', () => {
    const live = Array.from({ length: 20 }, (_, i) => rec(`s${i}`));
    expect(buildMenuModel(live, () => 'ready', null, true, 'dark').sessions.length).toBeLessThan(20);
  });
});

describe('validSessionId', () => {
  const live = [rec('a'), rec('b')];
  it('finds a live session', () => expect(validSessionId('a', live)?.sessionId).toBe('a'));
  it('rejects unknown ids and non-strings', () => {
    expect(validSessionId('zzz', live)).toBeNull();
    expect(validSessionId(5, live)).toBeNull();
    expect(validSessionId({ toString: () => 'a' }, live)).toBeNull();
    expect(validSessionId('__proto__', live)).toBeNull();
  });
});
