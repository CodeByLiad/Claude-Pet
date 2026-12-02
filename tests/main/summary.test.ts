import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSummaryPrompt, cleanSummary, firstLine, parseLastTurn } from '../../src/main/summary/transcript';
import { runSummary } from '../../src/main/summary/run';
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

describe('runSummary', () => {
  const node = process.execPath;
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
});
