import { describe, expect, it } from 'vitest';
import { parseProcessTable, pickClaudePid, walkChain } from '../../src/hook/process';

describe('process table', () => {
  const text = [
    '  100   1 explorer.exe',
    '  200 100 WindowsTerminal.exe',
    '  300 200 pwsh.exe',
    '  400 300 claude.exe',
    '  500 400 bash.exe',
    '  600 500 /usr/local/bin/node',
    'garbage line',
  ].join('\n');

  it('parses pid, parent pid and base name', () => {
    const p = parseProcessTable(text);
    expect(p).toHaveLength(6);
    expect(p[5]).toEqual({ pid: 600, ppid: 500, name: 'node' });
  });
  it('walks up from a pid and stops at unknown or repeated parents', () => {
    const chain = walkChain(500, parseProcessTable(text));
    expect(chain.map((c) => c.pid)).toEqual([500, 400, 300, 200, 100]);
    expect(walkChain(999, parseProcessTable(text))).toEqual([]);
    expect(walkChain(1, [{ pid: 1, ppid: 1, name: 'x' }]).map((c) => c.pid)).toEqual([1]);
  });
  it('picks the claude process, else node, else null', () => {
    const p = parseProcessTable(text);
    expect(pickClaudePid(walkChain(500, p))).toBe(400);
    expect(pickClaudePid([{ pid: 7, ppid: 1, name: 'node.exe' }])).toBe(7);
    expect(pickClaudePid([{ pid: 7, ppid: 1, name: 'bash' }])).toBeNull();
  });
});
