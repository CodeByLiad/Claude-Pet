import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Usage } from '../shared/usage';
import { parseUsage } from './parse';

export const STDIN_CAP_BYTES = 1024 * 1024;
export const ORIGINAL_TIMEOUT_MS = 5000;

export interface StatusLinePaths {
  usageFile: string;
  configFile: string;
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

/** The user's own status line command saved at install, or null when there is none. */
export function readOriginalCommand(configFile: string): string | null {
  try {
    const cfg: unknown = JSON.parse(readFileSync(configFile, 'utf8'));
    if (isObject(cfg) && typeof cfg.command === 'string' && cfg.command.trim() !== '') return cfg.command;
  } catch {
    // No config, or unreadable: there is no original command.
  }
  return null;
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
  renameSync(tmp, file);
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
    const child = spawn(command, { shell: true, stdio: ['pipe', 'pipe', 'inherit'] });
    const timer = setTimeout(() => {
      child.kill();
      finish();
    }, ORIGINAL_TIMEOUT_MS);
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
    if (command) await runOriginal(command, input, out);
  } catch {
    // Nothing else to do: the status line prints nothing on failure.
  }
}
