import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { system32 } from '../../shared/systool';
import { cleanSummary } from './transcript';

export interface RunOptions { command?: string; args?: string[]; shell?: boolean; timeoutMs?: number; env?: NodeJS.ProcessEnv }

const DEFAULT_ARGS = ['-p', '--model', 'haiku', '--tools', ''];  // --tools "" disables every tool
// Fixed string used when a shell is needed (win32 resolves claude.cmd through cmd.exe).
const SHELL_COMMAND = 'claude -p --model haiku --tools ""';

export interface Invocation { command: string; args?: string[]; shell: boolean }

// Decides how to spawn. In shell mode there is no args array (avoids DEP0190) and the
// command is the fixed string. The prompt is never part of the command line.
export function buildInvocation(opts: RunOptions, platform: NodeJS.Platform = process.platform): Invocation {
  const shell = opts.shell ?? (opts.command === undefined && platform === 'win32');
  if (shell) return { command: SHELL_COMMAND, shell: true };
  return { command: opts.command ?? 'claude', args: opts.args ?? DEFAULT_ARGS, shell: false };
}

// On win32 with shell:true the child is cmd.exe, and child.kill() leaves the node.exe that
// claude.cmd started running. taskkill /T kills the whole tree. Falls back to child.kill().
export function killProcessTree(
  child: { pid?: number; kill: () => unknown },
  platform: NodeJS.Platform = process.platform,
  spawnFn: typeof spawn = spawn,
): void {
  if (platform !== 'win32' || child.pid === undefined) { child.kill(); return; }
  try {
    const killer = spawnFn(system32('taskkill.exe'), ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    killer.on('error', () => child.kill());
  } catch {
    child.kill();
  }
}

export function runSummary(prompt: string, opts: RunOptions = {}): Promise<string | null> {
  const inv = buildInvocation(opts);
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    const finish = (v: string | null) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
    // Summaries always use the user's Claude login, never an API key from the environment.
    const env: NodeJS.ProcessEnv = { ...process.env, ...opts.env, CLAUDE_PET_INTERNAL: '1' };
    for (const k of Object.keys(env)) if (/^ANTHROPIC_API_KEY$/i.test(k)) delete env[k];
    let child: ReturnType<typeof spawn>;
    try {
      child = inv.args
        ? spawn(inv.command, inv.args, { shell: inv.shell, windowsHide: true, cwd: homedir(), env })
        : spawn(inv.command, { shell: inv.shell, windowsHide: true, cwd: homedir(), env });
    } catch {
      resolve(null);
      return;
    }
    const timer = setTimeout(() => { killProcessTree(child); finish(null); }, opts.timeoutMs ?? 30_000);
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (c: string) => { out += c; });
    child.on('error', () => finish(null));
    child.on('close', (code) => finish(code === 0 ? cleanSummary(out) : null));
    child.stdin?.on('error', () => { /* child exited early */ });
    child.stdin?.end(prompt);
  });
}
