import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSync } from 'esbuild';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runStatusLine, readOriginalCommand, readOriginalStatusLine } from '../../src/statusline/run';
import { statusLineCommand } from '../../src/setup/settings';

// A fake "user's own status line": prints a marker plus whatever it received on stdin.
let dir: string;
let usageFile: string;
let configFile: string;
let origScript: string;

class Sink {
  chunks: Buffer[] = [];
  write(chunk: string | Buffer): boolean {
    this.chunks.push(Buffer.from(chunk));
    return true;
  }
  text(): string {
    return Buffer.concat(this.chunks).toString('utf8');
  }
}

const quote = (p: string): string => `"${p}"`;

const input = JSON.stringify({
  model: { id: 'x' },
  rate_limits: {
    five_hour: { used_percentage: 33, resets_at: 1_700_003_600 },
    seven_day: { used_percentage: 12, resets_at: 1_700_600_000 },
  },
});

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'claude-pet-sl-'));
  mkdirSync(join(dir, 'claude-pet'), { recursive: true });
  usageFile = join(dir, 'claude-pet', 'usage.json');
  configFile = join(dir, 'claude-pet', 'statusline.json');
  origScript = join(dir, 'orig.js');
  writeFileSync(origScript, "process.stdin.setEncoding('utf8'); let d=''; process.stdin.on('data', c => d += c); process.stdin.on('end', () => process.stdout.write('ORIGINAL-MARK ' + d.length));");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('status line run', () => {
  it('passes the original command stdout through unchanged and writes usage.json', async () => {
    writeFileSync(configFile, JSON.stringify({ command: `${quote(process.execPath)} ${quote(origScript)}` }));
    const out = new Sink();
    await runStatusLine(input, { usageFile, configFile }, out as unknown as NodeJS.WritableStream);

    expect(out.text()).toBe(`ORIGINAL-MARK ${input.length}`);
    expect(existsSync(usageFile)).toBe(true);
    const usage = JSON.parse(readFileSync(usageFile, 'utf8'));
    expect(usage.fiveHour).toEqual({ usedPercentage: 33, resetsAt: 1_700_003_600_000 });
    expect(usage.sevenDay).toEqual({ usedPercentage: 12, resetsAt: 1_700_600_000_000 });
  });

  it('prints nothing and still writes usage when there is no original command', async () => {
    const out = new Sink();
    await runStatusLine(input, { usageFile, configFile }, out as unknown as NodeJS.WritableStream);
    expect(out.text()).toBe('');
    expect(existsSync(usageFile)).toBe(true);
  });

  it('never writes usage.json when the input has no valid rate limits', async () => {
    const out = new Sink();
    await runStatusLine('not json at all', { usageFile, configFile }, out as unknown as NodeJS.WritableStream);
    expect(existsSync(usageFile)).toBe(false);
    expect(out.text()).toBe('');
  });

  it('reads the original command from config only when it is a non-empty string', () => {
    expect(readOriginalCommand(configFile)).toBeNull();
    writeFileSync(configFile, 'not json');
    expect(readOriginalCommand(configFile)).toBeNull();
    writeFileSync(configFile, JSON.stringify({ command: '' }));
    expect(readOriginalCommand(configFile)).toBeNull();
    writeFileSync(configFile, JSON.stringify({ command: 42 }));
    expect(readOriginalCommand(configFile)).toBeNull();
    writeFileSync(configFile, JSON.stringify({ command: 'echo hi' }));
    expect(readOriginalCommand(configFile)).toBe('echo hi');
  });

  it('reads the whole saved status line object, and still reads a legacy {command} file', () => {
    const full = { type: 'command', command: 'my-line', padding: 2, refreshInterval: 5 };
    writeFileSync(configFile, JSON.stringify(full));
    expect(readOriginalStatusLine(configFile)).toEqual(full);
    writeFileSync(configFile, JSON.stringify({ command: 'old-line' }));
    expect(readOriginalStatusLine(configFile)).toEqual({ command: 'old-line' });
  });

  it('refuses to run an original that is our own status line command', async () => {
    const self = join(dir, 'statusline.js');
    writeFileSync(self, "process.stdout.write('SELF-MARK')");
    writeFileSync(configFile, JSON.stringify({ command: statusLineCommand(self) }));
    const out = new Sink();
    await runStatusLine(input, { usageFile, configFile, statusLinePath: self }, out as unknown as NodeJS.WritableStream);
    expect(out.text()).toBe('');
  });

  it('removes its temp file when the rename into place fails', async () => {
    // A directory at the usage path makes the rename fail, so the tmp file must not be left behind.
    const blocked = join(dir, 'claude-pet', 'usage.json');
    mkdirSync(blocked);
    writeFileSync(join(blocked, 'keep'), 'x');
    const out = new Sink();
    await runStatusLine(input, { usageFile: blocked, configFile }, out as unknown as NodeJS.WritableStream);
    expect(readdirSync(join(dir, 'claude-pet')).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('stops a hung original within about 6 s, kills its process tree, and exits 0', async () => {
    // Build the real entry point and run it as Claude Code would: a separate node process.
    const bundle = join(dir, 'statusline.cjs');
    buildSync({ entryPoints: [join(process.cwd(), 'src', 'statusline', 'index.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });

    const home = join(dir, 'home');
    mkdirSync(join(home, '.claude', 'claude-pet'), { recursive: true });
    const config = join(home, '.claude', 'claude-pet', 'statusline.json');
    const grandchildPid = join(dir, 'grandchild.pid');
    const sleeper = join(dir, 'sleeper.js');
    writeFileSync(sleeper, `require('node:fs').writeFileSync(${JSON.stringify(grandchildPid)}, String(process.pid)); setTimeout(() => {}, 60000);`);
    writeFileSync(config, JSON.stringify({ command: `${quote(process.execPath)} ${quote(sleeper)}` }));

    const started = Date.now();
    const child = spawn(process.execPath, [bundle], {
      env: { ...process.env, HOME: home, USERPROFILE: home },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    child.stdout.on('data', (c: Buffer) => (stdout += c.toString('utf8')));
    const code = await new Promise<number | null>((resolve) => {
      child.on('close', resolve);
      child.stdin.end(input);
    });
    const elapsed = Date.now() - started;

    let pid = 0;
    try {
      expect(code).toBe(0);
      expect(stdout).toBe('');
      expect(elapsed).toBeLessThan(6000);
      if (process.platform === 'win32') {
        pid = Number(readFileSync(grandchildPid, 'utf8'));
        expect(alive(pid)).toBe(false);
      }
    } finally {
      if (pid && alive(pid)) process.kill(pid);
    }
  }, 20000);
});
