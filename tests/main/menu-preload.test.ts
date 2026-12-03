import { beforeEach, describe, expect, it, vi } from 'vitest';

const bridge = vi.hoisted(() => ({ key: '', api: undefined as Record<string, (...args: unknown[]) => unknown> | undefined }));
const ipc = vi.hoisted(() => {
  const r: Record<string, unknown> = {};
  r.on = vi.fn(() => r);
  r.send = vi.fn(() => r);
  r.invoke = vi.fn(() => r);
  return r as { on: ReturnType<typeof vi.fn>; send: ReturnType<typeof vi.fn>; invoke: ReturnType<typeof vi.fn> };
});

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: (key: string, api: Record<string, (...a: unknown[]) => unknown>) => { bridge.key = key; bridge.api = api; } },
  ipcRenderer: ipc,
}));

beforeEach(async () => {
  vi.resetModules();
  ipc.send.mockClear();
  await import('../../src/main/menu-preload');
});

describe('menu preload API', () => {
  it('exposes window.menu with only functions', () => {
    expect(bridge.key).toBe('menu');
    for (const [name, v] of Object.entries(bridge.api!)) expect(typeof v, name).toBe('function');
  });
  it('returns nothing from every member', () => {
    const calls: Array<[string, unknown[]]> = [
      ['onModel', [() => undefined]], ['jump', ['a']], ['toggleSummaries', []], ['setTheme', ['dark']],
      ['hide', []], ['quit', []], ['close', []],
    ];
    for (const [name, args] of calls) expect(bridge.api![name](...args), name).toBeUndefined();
  });
  it('sends on fixed channels and never uses invoke', () => {
    bridge.api!.jump('abc');
    bridge.api!.setTheme('light');
    bridge.api!.quit();
    expect(ipc.send.mock.calls).toEqual([['menu-jump', 'abc'], ['menu-theme', 'light'], ['menu-quit']]);
    expect(ipc.invoke).not.toHaveBeenCalled();
  });
});
