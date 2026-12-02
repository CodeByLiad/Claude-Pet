import { describe, expect, it, vi } from 'vitest';
import { chooseWindow, chooseTarget, type ConsoleProbe, type WinInfo } from '../../src/main/jump/choose';

describe('chooseWindow', () => {
  const windows = [
    { handle: 'explorer', pid: 100 },
    { handle: 'terminal', pid: 200 },
    { handle: 'console', pid: 300 },
  ];
  it('picks the nearest ancestor that owns a window', () => {
    expect(chooseWindow([500, 400, 300, 200, 100], windows)?.handle).toBe('console');
    expect(chooseWindow([500, 400, 200, 100], windows)?.handle).toBe('terminal');
  });
  it('returns null when no ancestor has a window', () => {
    expect(chooseWindow([500, 400], windows)).toBeNull();
    expect(chooseWindow([], windows)).toBeNull();
  });
});

describe('chooseTarget', () => {
  const WT: WinInfo = { handle: 'wt-owner', pid: 30172 };
  const WT_PSEUDO: WinInfo = { handle: 'pseudo', pid: 30172 };
  const CONHOST: WinInfo = { handle: 'conhost', pid: 7777 };
  const EXPLORER: WinInfo = { handle: 'explorer-cabinet', pid: 11008 };
  const TERM: WinInfo = { handle: 'term-app', pid: 500 };
  const SHELL = new Set([11008]);

  function deps(over: {
    probe?: (pid: number) => ConsoleProbe | null;
    windows?: WinInfo[];
  } = {}) {
    const listWindows = vi.fn(() => over.windows ?? [EXPLORER, TERM]);
    return {
      probeConsole: vi.fn(over.probe ?? (() => null)),
      listWindows,
      isShellPid: (pid: number) => SHELL.has(pid),
    };
  }

  it('uses the console owner (Windows Terminal) before anything else', () => {
    const d = deps({
      probe: () => ({ owner: WT, window: WT_PSEUDO, windowVisible: true }),
      windows: [EXPLORER, TERM],
    });
    expect(chooseTarget([24316, 11008], 24316, d)).toEqual(WT);
    expect(d.probeConsole).toHaveBeenCalledWith(24316);
    expect(d.listWindows).not.toHaveBeenCalled();
  });

  it('uses the console window itself for classic conhost when it is visible', () => {
    const d = deps({ probe: () => ({ owner: null, window: CONHOST, windowVisible: true }) });
    expect(chooseTarget([24316, 500], 24316, d)).toEqual(CONHOST);
    expect(d.listWindows).not.toHaveBeenCalled();
  });

  it('falls through to the chain walk when the console window is hidden', () => {
    const d = deps({
      probe: () => ({ owner: null, window: CONHOST, windowVisible: false }),
      windows: [TERM],
    });
    expect(chooseTarget([24316, 500], 24316, d)).toEqual(TERM);
  });

  it('falls through to the chain walk when the console probe returns null (desktop app)', () => {
    const d = deps({ probe: () => null, windows: [TERM] });
    expect(chooseTarget([24316, 500], 24316, d)).toEqual(TERM);
    expect(d.probeConsole).toHaveBeenCalledWith(24316);
  });

  it('skips the console probe when claudePid is unknown', () => {
    const d = deps({ windows: [TERM] });
    expect(chooseTarget([24316, 500], null, d)).toEqual(TERM);
    expect(d.probeConsole).not.toHaveBeenCalled();
  });

  it('never picks an explorer window when the chain ends at explorer.exe', () => {
    const d = deps({ probe: () => null, windows: [EXPLORER] });
    expect(chooseTarget([24316, 11008], 24316, d)).toBeNull();
  });

  it('stops the walk at explorer.exe even if an ancestor above it owns a window', () => {
    const d = deps({ probe: () => null, windows: [EXPLORER, TERM] });
    expect(chooseTarget([24316, 11008, 500], 24316, d)).toBeNull();
  });

  it('returns null when the console is missing and no chain pid owns a window', () => {
    const d = deps({ probe: () => null, windows: [TERM] });
    expect(chooseTarget([24316, 900], 24316, d)).toBeNull();
  });
});
