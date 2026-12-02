import { sessionsDir } from '../shared/paths';
import { nextRecord, stateForEvent } from '../shared/session';
import type { HookInput, SessionContext } from '../shared/types';
import { pickClaudePid, walkChain, type ProcInfo } from './process';
import { deleteRecord, readRecord, safeId, writeRecord } from './store';

export interface HookDeps {
  home: string;
  now: number;
  env: Record<string, string | undefined>;
  startPid: number;
  platform: NodeJS.Platform;
  readProcs: (platform: NodeJS.Platform) => ProcInfo[];
  gitInfo: (cwd: string) => { project: string; branch: string };
  launch: (home: string) => void;
}

const baseName = (p: string): string => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? '';

export function runHook(raw: string, deps: HookDeps): void {
  if (deps.env.CLAUDE_PET_INTERNAL === '1') return;
  let input: HookInput;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    input = parsed as HookInput;
    for (const k of ['cwd', 'transcript_path', 'tool_name', 'message'] as const) {
      if (typeof input[k] !== 'string') delete input[k];
    }
  } catch {
    return;
  }
  const event = String(input.hook_event_name ?? '');
  const state = stateForEvent(event, input);
  if (!state) return;
  const id = safeId(String(input.session_id ?? ''));
  const dir = sessionsDir(deps.home);

  if (state === 'end') { deleteRecord(dir, id); return; }

  const prev = readRecord(dir, id);
  const cwd = input.cwd || prev?.cwd || '';
  const start = event === 'SessionStart';

  // SessionStart can be killed by its hook timeout while the slow lookups run, so the record is
  // written and the pet launched first, with whatever pids are already known.
  if (start) {
    const quick: SessionContext = {
      project: prev?.project ?? baseName(cwd), branch: prev?.branch ?? '',
      pidChain: prev?.pidChain ?? [], claudePid: prev?.claudePid ?? null,
    };
    writeRecord(dir, nextRecord(prev, id, state, input, deps.now, quick));
    try { deps.launch(deps.home); } catch { /* the record is already written */ }
  }

  let pidChain = prev?.pidChain ?? [];
  let claudePid = prev?.claudePid ?? null;
  if (!prev || start) {
    try {
      const chain = walkChain(deps.startPid, deps.readProcs(deps.platform));
      pidChain = chain.map((p) => p.pid);
      claudePid = pickClaudePid(chain);
    } catch { pidChain = []; claudePid = null; }
  }

  let project = prev?.project ?? baseName(cwd);
  let branch = prev?.branch ?? '';
  if (!prev || start || event === 'UserPromptSubmit') {
    try { ({ project, branch } = deps.gitInfo(cwd)); } catch { project = baseName(cwd); branch = ''; }
  }

  const ctx: SessionContext = { project, branch, pidChain, claudePid };
  writeRecord(dir, nextRecord(prev, id, state, input, deps.now, ctx));
}
