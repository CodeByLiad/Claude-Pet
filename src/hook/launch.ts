import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { launchFile, pidFile } from '../shared/paths';

function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

export function maybeLaunchPet(home: string): void {
  try {
    const pid = Number(readFileSync(pidFile(home), 'utf8').trim());
    if (pid > 0 && alive(pid)) return;
  } catch { /* no pid file: not running */ }
  try {
    const app = JSON.parse(readFileSync(launchFile(home), 'utf8')) as { command?: unknown; args?: unknown };
    if (typeof app.command !== 'string' || !Array.isArray(app.args)) return;
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(app.command, app.args.map(String), { detached: true, stdio: 'ignore', windowsHide: false, env });
    child.unref();
  } catch { /* setup not run: nothing to launch */ }
}
