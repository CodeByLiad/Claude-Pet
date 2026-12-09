import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { launchFile, pidFile } from '../shared/paths';

export interface LaunchDeps {
  alive(pid: number): boolean;
  // The program file name of a running process, null if no such process. May throw if it can't tell.
  imageName(pid: number): string | null;
  spawn(command: string, args: string[]): void;
}

// First field of `tasklist /FO CSV /NH` output, or null for its "INFO: No tasks" line.
export function parseTasklist(out: string): string | null {
  const m = /^"([^"]+)"/.exec(out.trim());
  return m ? m[1] : null;
}

// Absolute paths: a bare name could run a same-named program from the project folder the hook runs in.
const TASKLIST = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tasklist.exe');
const PS = '/bin/ps';

const defaultDeps: LaunchDeps = {
  alive(pid) {
    try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
  },
  imageName(pid) {
    if (process.platform === 'win32') {
      const out = execFileSync(TASKLIST, ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', timeout: 3000, windowsHide: true });
      return parseTasklist(out);
    }
    const out = execFileSync(PS, ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8', timeout: 3000 }).trim();
    return out ? basename(out) : null;
  },
  spawn(command, args) {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: false, env });
    child.on('error', () => { /* missing binary: nothing to launch */ });
    child.unref();
  },
};

// The saved pid counts as the pet only if it is alive AND runs the pet's own binary: after a reboot
// Windows can hand the old pid to an unrelated program. When unsure, report "not running"; launching
// a second pet is harmless because it quits on the single-instance lock.
function petRunning(home: string, command: string, deps: LaunchDeps): boolean {
  try {
    const pid = Number(readFileSync(pidFile(home), 'utf8').trim());
    if (!(pid > 0) || !deps.alive(pid)) return false;
    const name = deps.imageName(pid);
    return name !== null && name.toLowerCase() === basename(command).toLowerCase();
  } catch {
    return false;
  }
}

export function maybeLaunchPet(home: string, deps: LaunchDeps = defaultDeps): void {
  try {
    const app = JSON.parse(readFileSync(launchFile(home), 'utf8')) as { command?: unknown; args?: unknown };
    if (typeof app.command !== 'string' || !Array.isArray(app.args)) return;
    if (petRunning(home, app.command, deps)) return;
    deps.spawn(app.command, app.args.map(String));
  } catch { /* setup not run: nothing to launch */ }
}
