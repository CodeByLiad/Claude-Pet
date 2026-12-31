import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { system32 } from '../shared/systool';
import type { Usage } from '../shared/usage';
import { isPetCommand, type SavedStatusLine } from '../setup/settings';
import { parseUsage } from './parse';

export const STDIN_CAP_BYTES = 1024 * 1024;
export const ORIGINAL_TIMEOUT_MS = 5000;

export interface StatusLinePaths {
  usageFile: string;
  configFile: string;
  /** The pet's own status line script. An original that runs it is refused, so it cannot recurse. */
  statusLinePath?: string;
}

type Out = { write(chunk: Buffer | string): unknown };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads a stream up to `cap` bytes. Stops reading at the cap, so the rest is never buffered. */
export async function readCappedText(stream: AsyncIterable<Buffer | string>, cap: number = STDIN_CAP_BYTES): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    const room = cap - size;
    if (buf.length >= room) {
      chunks.push(buf.subarray(0, room));
      break;
    }
    chunks.push(buf);
    size += buf.length;
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** The user's status line saved at install (the whole object), or null when there is none. */
export function readOriginalStatusLine(configFile: string): SavedStatusLine | null {
  try {
    const cfg: unknown = JSON.parse(readFileSync(configFile, 'utf8'));
    if (isObject(cfg) && typeof cfg.command === 'string' && cfg.command.trim() !== '') return cfg as SavedStatusLine;
  } catch {
    // No config, or unreadable: there is no original command.
  }
  return null;
}

/** The user's own status line command saved at install, or null when there is none. */
export function readOriginalCommand(configFile: string): string | null {
  return readOriginalStatusLine(configFile)?.command ?? null;
}

function parseUsageText(text: string): Usage | null {
  try {
    return parseUsage(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Writes via a temp file and rename, so readers never see a half-written file. */
function writeUsageAtomic(file: string, usage: Usage): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(usage));
  try {
    renameSync(tmp, file);
  } catch (e) {
    try {
      unlinkSync(tmp);
    } catch {
      // The tmp file may already be gone; the rename error is the one to report.
    }
    throw e;
  }
}

/**
 * Kills the original and, on Windows, its whole tree. With shell: true the child is cmd.exe, and
 * child.kill() would leave the PowerShell or node grandchild running. `done` runs once the kill has finished.
 */
export function killTree(child: ChildProcess, done: () => void): void {
  if (process.platform === 'win32' && child.pid) {
    try {
      const killer = spawn(system32('taskkill.exe'), ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      killer.on('error', () => {
        child.kill();
        done();
      });
      killer.on('close', done);
      return;
    } catch {
      // Fall through to the plain kill below.
    }
  }
  child.kill();
  done();
}

/** Runs the user's command the way Claude Code would: same stdin, shell, stdout passed through. */
function runOriginal(command: string, input: string, out: Out): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.stdout?.destroy();
      child.stdin?.destroy();
      resolve();
    };
    const child = spawn(command, { shell: true, stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
    const timer = setTimeout(() => killTree(child, finish), ORIGINAL_TIMEOUT_MS);
    child.stdout?.on('data', (chunk: Buffer) => out.write(chunk));
    child.stdin?.on('error', () => undefined); // the command may exit before reading its stdin
    child.on('error', finish);
    child.on('close', finish);
    child.stdin?.end(input);
  });
}

/** Never throws. Writes usage when valid, then forwards to the user's original command if one is saved. */
export async function runStatusLine(input: string, paths: StatusLinePaths, out: Out = process.stdout): Promise<void> {
  try {
    const usage = parseUsageText(input);
    if (usage) writeUsageAtomic(paths.usageFile, usage);
  } catch {
    // Usage is best effort: a failed write must not break the user's status line.
  }
  try {
    const command = readOriginalCommand(paths.configFile);
    const isOurs = command !== null && paths.statusLinePath !== undefined && isPetCommand(command, paths.statusLinePath);
    if (command && !isOurs) await runOriginal(command, input, out);
  } catch {
    // Nothing else to do: the status line prints nothing on failure.
  }
}
