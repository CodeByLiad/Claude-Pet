import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { maybeLaunchPet, parseTasklist, type LaunchDeps } from '../../src/hook/launch';
import { launchFile, petDir, pidFile } from '../../src/shared/paths';

const ELECTRON = join('Projects', 'Pet', 'node_modules', 'electron', 'dist', 'electron.exe');
let home: string;

function deps(over: Partial<LaunchDeps> = {}): LaunchDeps & { spawn: ReturnType<typeof vi.fn> } {
  return {
    alive: () => true,
    imageName: () => 'electron.exe',
    spawn: vi.fn(),
    ...over,
  } as LaunchDeps & { spawn: ReturnType<typeof vi.fn> };
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'pet-launch-'));
  mkdirSync(petDir(home), { recursive: true });
  writeFileSync(launchFile(home), JSON.stringify({ command: ELECTRON, args: ['D:\\Projects\\Pet'] }));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe('maybeLaunchPet', () => {
  it('launches when there is no pid file', () => {
    const d = deps();
    maybeLaunchPet(home, d);
    expect(d.spawn).toHaveBeenCalledWith(ELECTRON, ['D:\\Projects\\Pet']);
  });

  it('skips the launch when the saved pid is a live process running the pet binary', () => {
    writeFileSync(pidFile(home), '14972');
    const d = deps({ imageName: () => 'Electron.EXE' });
    maybeLaunchPet(home, d);
    expect(d.spawn).not.toHaveBeenCalled();
  });

  it('launches when the saved pid was reused by another program after a reboot', () => {
    writeFileSync(pidFile(home), '14972');
    const d = deps({ imageName: () => 'uprock-mining.exe' });
    maybeLaunchPet(home, d);
    expect(d.spawn).toHaveBeenCalledOnce();
  });

  it('launches when the saved pid is dead', () => {
    writeFileSync(pidFile(home), '14972');
    const d = deps({ alive: () => false });
    maybeLaunchPet(home, d);
    expect(d.spawn).toHaveBeenCalledOnce();
  });

  it('launches when the process name cannot be read (a second pet quits by itself)', () => {
    writeFileSync(pidFile(home), '14972');
    const d = deps({ imageName: () => { throw new Error('tasklist failed'); } });
    maybeLaunchPet(home, d);
    expect(d.spawn).toHaveBeenCalledOnce();
  });

  it('launches when the process has gone between the alive check and the name lookup', () => {
    writeFileSync(pidFile(home), '14972');
    const d = deps({ imageName: () => null });
    maybeLaunchPet(home, d);
    expect(d.spawn).toHaveBeenCalledOnce();
  });

  it('does nothing when setup has not written app.json', () => {
    rmSync(launchFile(home));
    const d = deps({ alive: () => false });
    maybeLaunchPet(home, d);
    expect(d.spawn).not.toHaveBeenCalled();
  });
});

describe('parseTasklist', () => {
  it('reads the image name from tasklist CSV output', () => {
    expect(parseTasklist('"electron.exe","14972","Console","1","120,404 K"\r\n')).toBe('electron.exe');
  });
  it('returns null when tasklist finds no such process', () => {
    expect(parseTasklist('INFO: No tasks are running which match the specified criteria.\r\n')).toBeNull();
    expect(parseTasklist('')).toBeNull();
  });
});
