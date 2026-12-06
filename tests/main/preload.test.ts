import { beforeEach, describe, expect, it, vi } from 'vitest';

const bridge = vi.hoisted(() => ({ api: undefined as Record<string, (...args: unknown[]) => unknown> | undefined }));
const ipc = vi.hoisted(() => {
  const ipcRenderer: Record<string, unknown> = {};
  ipcRenderer.on = vi.fn(() => ipcRenderer);
  ipcRenderer.send = vi.fn(() => ipcRenderer);
  ipcRenderer.invoke = vi.fn(() => ipcRenderer);
  return ipcRenderer;
});

vi.mock('electron', () => ({
  contextBridge: {
    exposeInMainWorld: (_key: string, api: Record<string, (...args: unknown[]) => unknown>) => {
      bridge.api = api;
    },
  },
  ipcRenderer: ipc,
}));

beforeEach(async () => {
  vi.resetModules();
  bridge.api = undefined;
  await import('../../src/main/preload');
});

describe('preload API', () => {
  it('exposes window.pet', () => {
    expect(bridge.api).toBeDefined();
  });

  it('never returns the ipcRenderer object through the bridge', () => {
    const api = bridge.api!;
    const calls: Array<[string, unknown[]]> = [
      ['onView', [() => undefined]],
      ['setInteractive', [true]],
      ['dragStart', []],
      ['dragMove', []],
      ['dragEnd', []],
      ['click', []],
      ['menu', []],
      ['cardRect', [{ x: 4, y: 163, w: 548, h: 91 }]],
      ['alive', []],
    ];
    for (const [name, args] of calls) {
      const result = api[name](...args);
      expect(result, `${name} must return nothing`).toBeUndefined();
    }
  });

  it('sends the card rect on the fixed card-rect channel with only the four numbers', () => {
    bridge.api!.cardRect({ x: 4, y: 163, w: 548, h: 91, extra: 'ignored' });
    expect(ipc.send).toHaveBeenLastCalledWith('card-rect', { x: 4, y: 163, w: 548, h: 91 });
  });

  it('sends the paint heartbeat on the alive channel with no payload', () => {
    bridge.api!.alive('ignored');
    expect(ipc.send).toHaveBeenLastCalledWith('alive');
  });

  it('exposes no member that is the ipcRenderer object or a function from it', () => {
    const api = bridge.api!;
    for (const [name, value] of Object.entries(api)) {
      expect(value, `${name}`).not.toBe(ipc);
      expect(typeof value, `${name}`).toBe('function');
    }
  });
});
