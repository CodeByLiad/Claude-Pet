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
const POWERSHELL = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const PS = '/bin/ps';

export interface Starter {
  platform: NodeJS.Platform;
  // Starts a command line outside the caller's Windows job. Throws when it could not be started.
  breakaway(commandLine: string): void;
  direct(command: string, args: string[]): void;
}

// A Windows command line that the target program splits back into exactly these parts.
export function commandLine(command: string, args: string[]): string {
  return [command, ...args].map((a) => `"${a.replace(/(\\*)("|$)/g, (_m, slashes: string, end: string) => slashes + slashes + (end && '\\"'))}"`).join(' ');
}

// WMI creates the process itself, so it is not in the job of whoever runs this hook. The command line goes
// through the environment, so no part of it is ever parsed as PowerShell. The new process gets the user's
// default environment: variables set only in the launching shell do not reach the pet.
const WMI_CREATE = [
  "$ErrorActionPreference = 'Stop'",
  '$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $env:CLAUDE_PET_COMMAND; CurrentDirectory = $env:USERPROFILE }',
  'exit [int]$r.ReturnValue',
].join('; ');

export function wmiCreateCall(line: string, base: NodeJS.ProcessEnv): { args: string[]; env: NodeJS.ProcessEnv } {
  const env: NodeJS.ProcessEnv = { ...base, CLAUDE_PET_COMMAND: line };
  // PowerShell 7's module path can stop Windows PowerShell from loading its own modules.
  for (const k of Object.keys(env)) if (/^PSModulePath$/i.test(k)) delete env[k];
  return { args: ['-NoProfile', '-NonInteractive', '-Command', WMI_CREATE], env };
}

const defaultStarter: Starter = {
  platform: process.platform,
  breakaway(line) {
    const { args, env } = wmiCreateCall(line, process.env);
    execFileSync(POWERSHELL, args, { env, stdio: 'ignore', timeout: 6000, windowsHide: true });
  },
  direct(command, args) {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: false, env });
    child.on('error', () => { /* missing binary: nothing to launch */ });
    child.unref();
  },
};

// On Windows a child joins its parent's job, so the pet was closed together with the Claude desktop app
// (for example on an app update). Start it outside that job; if that fails, a pet inside it beats no pet.
export function startPet(command: string, args: string[], s: Starter = defaultStarter): void {
  if (s.platform === 'win32') {
    try { s.breakaway(commandLine(command, args)); return; } catch { /* start it directly */ }
  }
  s.direct(command, args);
}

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
  spawn: (command, args) => startPet(command, args),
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
