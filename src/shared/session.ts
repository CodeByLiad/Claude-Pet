import { truncateText } from './text';
import type { HookInput, PetState, SessionContext, SessionRecord } from './types';

const STATES: PetState[] = ['ready', 'working', 'waiting', 'done'];
const MAX_DETAIL = 60;

export function stateForEvent(event: string, input: HookInput): PetState | 'end' | null {
  switch (event) {
    case 'SessionStart': return 'ready';
    case 'UserPromptSubmit':
    case 'PreToolUse':
    case 'PostToolUse': return 'working';
    case 'Notification':
      return input.notification_type === 'permission_prompt' || /permission/i.test(input.message ?? '') ? 'waiting' : null;
    case 'Stop': return 'done';
    case 'SessionEnd': return 'end';
    default: return null;
  }
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const baseName = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? '';
export const capDetail = (s: string): string => truncateText(s, MAX_DETAIL);

export function describeTool(tool: string, input: Record<string, unknown> | undefined): string {
  const i = input ?? {};
  let d = '';
  switch (tool) {
    case 'Edit': case 'MultiEdit': case 'Write': case 'Read': case 'NotebookEdit':
      d = baseName(str(i.file_path) || str(i.notebook_path)); break;
    case 'Bash':
      d = str(i.description) || str(i.command).split('\n')[0]; break;
    case 'Grep': case 'Glob':
      d = str(i.pattern); break;
    case 'WebFetch':
      try { d = new URL(str(i.url)).host; } catch { d = ''; } break;
    case 'WebSearch':
      d = str(i.query); break;
    case 'Task': case 'Agent':
      d = str(i.description); break;
  }
  return capDetail(d.trim());
}

export function buildRequest(tool: string, detail: string, message: string | undefined): string {
  if (tool) return `Allow ${tool}${detail ? `: ${detail}` : ''}?`;
  return message?.trim() || 'Claude needs your input';
}

export function nextRecord(prev: SessionRecord | null, sessionId: string, state: PetState, input: HookInput, now: number, ctx: SessionContext): SessionRecord {
  const p = prev?.state;
  const busy = p === 'working' || p === 'waiting';
  let since = now;
  let workStart = now;
  if (state === 'working') {
    if (busy && prev) workStart = prev.workStart;
    if (p === 'working' && prev) since = prev.since;
  } else if (state === 'waiting' || state === 'done') {
    if (busy && prev) workStart = prev.workStart;
    if (p === state && prev) since = prev.since;
  }

  let tool = prev?.tool ?? '';
  let detail = prev?.detail ?? '';
  const event = input.hook_event_name;
  if (event === 'UserPromptSubmit' || state === 'ready') { tool = ''; detail = ''; }
  if (event === 'PreToolUse') { tool = str(input.tool_name); detail = describeTool(tool, input.tool_input); }

  return {
    version: 1,
    sessionId,
    state,
    since,
    workStart,
    updated: now,
    tool,
    detail,
    request: state === 'waiting' ? buildRequest(tool, detail, input.message) : '',
    cwd: input.cwd || prev?.cwd || '',
    project: ctx.project,
    branch: ctx.branch,
    transcriptPath: input.transcript_path || prev?.transcriptPath || '',
    pidChain: ctx.pidChain,
    claudePid: ctx.claudePid,
  };
}

const isPid = (n: unknown): boolean => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;

export function isSessionRecord(x: unknown): x is SessionRecord {
  if (!x || typeof x !== 'object') return false;
  const r = x as Record<string, unknown>;
  const nums = ['since', 'workStart', 'updated'].every((k) => typeof r[k] === 'number');
  const strs = ['sessionId', 'tool', 'detail', 'request', 'cwd', 'project', 'branch', 'transcriptPath'].every((k) => typeof r[k] === 'string');
  return r.version === 1 && STATES.includes(r.state as PetState) && nums && strs
    && Array.isArray(r.pidChain) && r.pidChain.every(isPid) && (r.claudePid === null || isPid(r.claudePid));
}
