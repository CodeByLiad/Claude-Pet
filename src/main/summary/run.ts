import { spawn } from 'node:child_process';
import { cleanSummary } from './transcript';

export interface RunOptions { command?: string; args?: string[]; shell?: boolean; timeoutMs?: number; env?: NodeJS.ProcessEnv }

export function runSummary(prompt: string, opts: RunOptions = {}): Promise<string | null> {
  const command = opts.command ?? 'claude';
  const args = opts.args ?? ['-p', '--model', 'haiku'];
  // Only the fixed default `claude` command uses a shell (so claude.cmd resolves on Windows).
  // The prompt always goes on stdin, never on the command line.
  const shell = opts.shell ?? (opts.command === undefined && process.platform === 'win32');
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    const finish = (v: string | null) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(command, args, { shell, windowsHide: true, env: { ...process.env, ...opts.env, CLAUDE_PET_INTERNAL: '1' } });
    } catch {
      resolve(null);
      return;
    }
    const timer = setTimeout(() => { child.kill(); finish(null); }, opts.timeoutMs ?? 30_000);
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (c: string) => { out += c; });
    child.on('error', () => finish(null));
    child.on('close', (code) => finish(code === 0 ? cleanSummary(out) : null));
    child.stdin?.on('error', () => { /* child exited early */ });
    child.stdin?.end(prompt);
  });
}
