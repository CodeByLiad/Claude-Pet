import { execFileSync } from 'node:child_process';
import { POWERSHELL } from '../shared/systool';

export interface ProcInfo { pid: number; ppid: number; name: string }

export function parseProcessTable(text: string): ProcInfo[] {
  const out: ProcInfo[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/);
    if (!m) continue;
    const name = m[3].trim().split(/[\\/]/).pop() ?? '';
    out.push({ pid: Number(m[1]), ppid: Number(m[2]), name });
  }
  return out;
}

export function walkChain(start: number, procs: ProcInfo[], max = 20): ProcInfo[] {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const chain: ProcInfo[] = [];
  const seen = new Set<number>();
  let cur = byPid.get(start);
  while (cur && !seen.has(cur.pid) && chain.length < max) {
    chain.push(cur);
    seen.add(cur.pid);
    cur = byPid.get(cur.ppid);
  }
  return chain;
}

export function pickClaudePid(chain: ProcInfo[]): number | null {
  const claude = chain.find((p) => /^claude(\.exe)?$/i.test(p.name));
  if (claude) return claude.pid;
  const node = chain.find((p) => /^node(\.exe)?$/i.test(p.name));
  return node ? node.pid : null;
}

export function readProcessTable(platform: NodeJS.Platform): ProcInfo[] {
  if (platform === 'win32') {
    const out = execFileSync(POWERSHELL, [
      '-NoProfile', '-NonInteractive', '-Command',
      "Get-CimInstance Win32_Process | ForEach-Object { '{0} {1} {2}' -f $_.ProcessId,$_.ParentProcessId,$_.Name }",
    ], { encoding: 'utf8', timeout: 2500, windowsHide: true });
    return parseProcessTable(out);
  }
  return parseProcessTable(execFileSync('/bin/ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8', timeout: 2000 }));
}
