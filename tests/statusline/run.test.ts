import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runStatusLine, readOriginalCommand } from '../../src/statusline/run';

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
});
