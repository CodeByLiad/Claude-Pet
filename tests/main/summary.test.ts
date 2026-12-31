import { system32 } from '../../src/shared/systool';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { buildSummaryPrompt, cleanSummary, firstLine, parseLastTurn } from '../../src/main/summary/transcript';
import { buildInvocation, killProcessTree, runSummary } from '../../src/main/summary/run';
import { SummaryCache, summaryKey } from '../../src/main/summary/cache';

const line = (o: object) => JSON.stringify(o);
const transcript = [
  line({ type: 'user', message: { role: 'user', content: 'old prompt' } }),
  line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'old reply' }] } }),
  line({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Fix the login bug' }] } }),
  line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Read', input: {} }] } }),
  line({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content: 'file text' }] } }),
  line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Edit', input: {} }] } }),
  line({ type: 'user', isMeta: true, message: { role: 'user', content: 'meta note' } }),
  line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: '\n\nFixed it.\nThe token check used < instead of <=.' }] } }),
  'not json',
].join('\n');

describe('parseLastTurn', () => {
  it('takes the last real prompt, the tools used and the final reply', () => {
    expect(parseLastTurn(transcript)).toEqual({ prompt: 'Fix the login bug', tools: ['Read', 'Edit'], reply: 'Fixed it.\nThe token check used < instead of <=.' });
  });
  it('returns null without a prompt', () => {
    expect(parseLastTurn('')).toBeNull();
  });
});

describe('text helpers', () => {
  it('firstLine skips blank lines and caps length', () => {
    expect(firstLine('\n\n  Hello there\nmore')).toBe('Hello there');
    expect(firstLine('x'.repeat(200), 10)).toBe('xxxxxxxxx…');
  });
  it('buildSummaryPrompt includes the parts and respects the cap', () => {
    const p = buildSummaryPrompt({ prompt: 'Fix bug', tools: ['Edit'], reply: 'Done' });
    expect(p).toContain('Fix bug');
    expect(p).toContain('Edit');
    expect(p).toContain('Done');
    expect(p).toContain('12 words');
    expect(buildSummaryPrompt({ prompt: 'p'.repeat(20000), tools: [], reply: 'r'.repeat(20000) }).length).toBeLessThanOrEqual(8000);
  });
  it('cleanSummary keeps one clean line', () => {
    expect(cleanSummary('  "Fixed the login bug."  \nextra')).toBe('Fixed the login bug.');
    expect(cleanSummary('Summary: Added tests')).toBe('Added tests');
    expect(cleanSummary('`Refactored hook`')).toBe('Refactored hook');
    expect(cleanSummary('   \n  ')).toBeNull();
    expect(cleanSummary('w '.repeat(100))!.length).toBeLessThanOrEqual(100);
  });
});

describe('buildInvocation', () => {
  it('uses one fixed shell string with no args array on win32', () => {
    const inv = buildInvocation({}, 'win32');
    expect(inv.shell).toBe(true);
    expect(inv.command).toBe('claude -p --model haiku --tools ""');
    expect(inv.args).toBeUndefined();
  });
  it('spawns claude with an args array elsewhere', () => {
    expect(buildInvocation({}, 'linux')).toEqual({ command: 'claude', args: ['-p', '--model', 'haiku', '--tools', ''], shell: false });
  });
  it('does not shell a custom command unless shell is asked for', () => {
    expect(buildInvocation({ command: 'x', args: ['a'] }, 'win32')).toEqual({ command: 'x', args: ['a'], shell: false });
  });
});

const fakeChild = (pid?: number) => ({ pid, kill: vi.fn() as () => unknown });
const asSpawn = (fn: unknown) => fn as typeof spawn;

describe('killProcessTree', () => {
  it('falls back to child.kill when there is no pid', () => {
    const c = fakeChild(undefined);
    killProcessTree(c, 'win32');
    expect(c.kill).toHaveBeenCalledTimes(1);
  });
  it('runs taskkill with /T /F on win32 and does not kill only the shell', () => {
    const c = fakeChild(1234);
    const sp = vi.fn(() => new EventEmitter());
    killProcessTree(c, 'win32', asSpawn(sp));
    expect(sp).toHaveBeenCalledWith(system32('taskkill.exe'), ['/pid', '1234', '/T', '/F'], expect.objectContaining({ windowsHide: true, stdio: 'ignore' }));
    expect(c.kill).not.toHaveBeenCalled();
  });
  it('falls back to child.kill when taskkill cannot be spawned', () => {
    const c = fakeChild(1234);
    killProcessTree(c, 'win32', asSpawn(() => { throw new Error('ENOENT'); }));
    expect(c.kill).toHaveBeenCalledTimes(1);
  });
  it('falls back to child.kill when the taskkill process emits error', () => {
    const c = fakeChild(1234);
    const proc = new EventEmitter();
    killProcessTree(c, 'win32', asSpawn(() => proc));
    proc.emit('error', new Error('spawn failed'));
    expect(c.kill).toHaveBeenCalledTimes(1);
  });
  it('uses child.kill on other platforms', () => {
    const c = fakeChild(1234);
    const sp = vi.fn();
    killProcessTree(c, 'linux', asSpawn(sp));
    expect(sp).not.toHaveBeenCalled();
    expect(c.kill).toHaveBeenCalledTimes(1);
  });
  it.skipIf(process.platform !== 'win32')('kills a real grandchild process on win32', async () => {
    const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    const script = 'const {spawn}=require("node:child_process");const g=spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"ignore"});console.log(g.pid);setInterval(()=>{},1000);';
    const child = spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    let grandchild = NaN;
    try {
      grandchild = await new Promise<number>((resolve, reject) => {
        let buf = '';
        child.stdout!.setEncoding('utf8');
        child.stdout!.on('data', (c: string) => {
          buf += c;
          if (buf.includes('\n')) resolve(Number(buf.split('\n')[0]));
        });
        child.on('error', reject);
      });
      expect(alive(grandchild)).toBe(true);
      killProcessTree(child);
      const deadline = Date.now() + 2000;
      while (alive(grandchild) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
      expect(alive(grandchild)).toBe(false);
    } finally {
      if (Number.isFinite(grandchild)) { try { process.kill(grandchild); } catch { /* already gone */ } }
      child.kill();
    }
  }, 15_000);
});

describe('runSummary', () => {
  const node = process.execPath;
  it.skipIf(process.platform !== 'win32')('kills the grandchild when runSummary times out on win32', async () => {
    const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    const pidFile = join(mkdtempSync(join(tmpdir(), 'pet-sum-pid-')), 'gc.pid');
    const script = 'const {spawn}=require("node:child_process");const fs=require("node:fs");const g=spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"ignore"});fs.writeFileSync(process.env.PET_PID_FILE,String(g.pid));setInterval(()=>{},1000);';
    let grandchild = NaN;
    try {
      expect(await runSummary('x', { command: node, args: ['-e', script], timeoutMs: 1500, env: { PET_PID_FILE: pidFile } })).toBeNull();
      const deadline = Date.now() + 2000;
      while (!Number.isFinite(grandchild) && Date.now() < deadline) {
        try { grandchild = Number(readFileSync(pidFile, 'utf8')); } catch { await new Promise((r) => setTimeout(r, 50)); }
      }
      expect(Number.isFinite(grandchild)).toBe(true);
      const end = Date.now() + 2000;
      while (alive(grandchild) && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
      expect(alive(grandchild)).toBe(false);
    } finally {
      if (Number.isFinite(grandchild)) { try { process.kill(grandchild); } catch { /* already gone */ } }
      rmSync(join(pidFile, '..'), { recursive: true, force: true });
    }
  }, 15_000);
  it('never passes ANTHROPIC_API_KEY to the child, even from opts.env', async () => {
    const prev = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = 'sk-test-not-real';
    try {
      const script = 'process.stdin.resume();process.stdin.on("end",()=>console.log(String(process.env.ANTHROPIC_API_KEY)))';
      expect(await runSummary('x', { command: node, args: ['-e', script] })).toBe('undefined');
      expect(await runSummary('x', { command: node, args: ['-e', script], env: { ANTHROPIC_API_KEY: 'sk-other' } })).toBe('undefined');
    } finally {
      if (prev === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = prev;
    }
  });
  it('returns the cleaned output of the command, reading the prompt from stdin', async () => {
    const script = 'let d="";process.stdin.on("data",c=>d+=c);process.stdin.on("end",()=>console.log(JSON.stringify("Got "+d.trim())))';
    expect(await runSummary('hello', { command: node, args: ['-e', script] })).toBe('Got hello');
  });
  it('sets CLAUDE_PET_INTERNAL for the child', async () => {
    const script = 'process.stdin.resume();process.stdin.on("end",()=>console.log(process.env.CLAUDE_PET_INTERNAL))';
    expect(await runSummary('x', { command: node, args: ['-e', script] })).toBe('1');
  });
  it('returns null on timeout, failure or a missing command', async () => {
    expect(await runSummary('x', { command: node, args: ['-e', 'setTimeout(()=>{},5000)'], timeoutMs: 200 })).toBeNull();
    expect(await runSummary('x', { command: node, args: ['-e', 'process.exit(3)'] })).toBeNull();
    expect(await runSummary('x', { command: 'definitely-not-a-command-xyz', args: [] })).toBeNull();
  });
});

describe('SummaryCache', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pet-sum-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  it('persists summaries by session and task', () => {
    const f = join(dir, 'summaries.json');
    new SummaryCache(f).set(summaryKey('s1', 42), 'Fixed bug');
    expect(new SummaryCache(f).get('s1:42')).toBe('Fixed bug');
    expect(new SummaryCache(join(dir, 'none.json')).get('s1:42')).toBeUndefined();
  });
  it('set keeps the value in memory and does not throw when the folder cannot be created', () => {
    const blocker = join(dir, 'blocker');
    writeFileSync(blocker, 'x');
    const c = new SummaryCache(join(blocker, 'summaries.json'));
    expect(() => c.set(summaryKey('s2', 7), 'Kept')).not.toThrow();
    expect(c.get('s2:7')).toBe('Kept');
  });
});
