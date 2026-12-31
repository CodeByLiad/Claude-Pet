import { EventEmitter } from 'node:events';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Windows looks for a bare program name in the child's working folder first. The hook and the status line
// run in the user's project, so these calls must use a full path or start somewhere else.
const cp = vi.hoisted(() => ({ execFileSync: vi.fn(() => ''), spawn: vi.fn() }));
vi.mock('node:child_process', () => cp);

import { gitInfo } from '../../src/hook/git';
import { readProcessTable } from '../../src/hook/process';
import { runSummary } from '../../src/main/summary/run';
import { POWERSHELL, system32 } from '../../src/shared/systool';
import { killTree } from '../../src/statusline/run';

const child = () => Object.assign(new EventEmitter(), { pid: 42, kill: vi.fn(), unref: vi.fn() });
const real = process.platform;
const platform = (value: string): void => { Object.defineProperty(process, 'platform', { value }); };
afterEach(() => { platform(real); vi.clearAllMocks(); });

describe('programs never start from the project folder', () => {
  it('git starts in the home folder and gets the project as an argument', () => {
    gitInfo('some/project');
    expect(cp.execFileSync).toHaveBeenCalledWith('git', expect.arrayContaining(['-C', resolve('some/project')]), expect.objectContaining({ cwd: homedir() }));
  });

  it('git is not started without a project folder', () => {
    expect(gitInfo('')).toEqual({ project: '', branch: '' });
    expect(cp.execFileSync).not.toHaveBeenCalled();
  });

  it('the process table uses PowerShell by full path', () => {
    readProcessTable('win32');
    expect(cp.execFileSync).toHaveBeenCalledWith(POWERSHELL, expect.anything(), expect.anything());
    expect(POWERSHELL).toMatch(/^[A-Z]:\\.*\\System32\\WindowsPowerShell\\v1\.0\\powershell\.exe$/i);
  });

  it('the status line uses taskkill by full path', () => {
    platform('win32');
    cp.spawn.mockReturnValue(child());
    killTree(child() as never, () => undefined);
    expect(cp.spawn).toHaveBeenCalledWith(system32('taskkill.exe'), ['/pid', '42', '/T', '/F'], expect.anything());
  });

  it('a directly started pet and its summaries run in the home folder', async () => {
    cp.spawn.mockImplementation(() => { const c = child(); queueMicrotask(() => c.emit('error', new Error('stop'))); return c; });
    platform('linux');
    vi.resetModules();
    (await import('../../src/hook/launch')).startPet('electron', ['app']);
    await runSummary('prompt');
    expect(cp.spawn).toHaveBeenCalledTimes(2);
    for (const call of cp.spawn.mock.calls) expect(call.at(-1)).toMatchObject({ cwd: homedir() });
  });
});
