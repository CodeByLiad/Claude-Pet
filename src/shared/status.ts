import type { PetState, PetView, SessionRecord } from './types';

export const SPINNER_VERBS = [
  'Forging', 'Herding', 'Stewing', 'Brewing', 'Ideating', 'Crafting', 'Honking',
  'Hustling', 'Whirring', 'Thinking', 'Clauding', 'Doodling', 'Noodling', 'Hatching',
  'Finagling', 'Churning', 'Shucking', 'Puttering', 'Tinkering', 'Moseying', 'Conjuring',
  'Mustering', 'Wrangling', 'Pondering', 'Crunching', 'Cogitating', 'Marinating', 'Simmering',
];

export function formatDuration(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

const VERB: Record<string, [string, string]> = {
  Edit: ['Editing', 'Editing files'], MultiEdit: ['Editing', 'Editing files'], Write: ['Editing', 'Editing files'],
  NotebookEdit: ['Editing', 'Editing files'], Read: ['Reading', 'Reading files'],
  Bash: ['Running', 'Running a command'], Grep: ['Searching for', 'Searching the code'], Glob: ['Searching for', 'Searching the code'],
  WebFetch: ['Browsing', 'Browsing the web'], WebSearch: ['Searching the web for', 'Browsing the web'],
  Task: ['Subagent:', 'Running a subagent'], Agent: ['Subagent:', 'Running a subagent'], TodoWrite: ['Planning', 'Planning'],
};

export function actionText(tool: string, detail: string): string {
  if (!tool) return 'Thinking';
  const v = VERB[tool];
  if (v) return detail ? `${v[0]} ${detail}` : v[1];
  return tool.startsWith('mcp__') ? 'Using a tool' : tool;
}

export function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, Math.max(0, max - 1)) + '…' : text;
}

export function stateLabel(state: PetState): string {
  return { ready: 'Ready', working: 'Working', waiting: 'Needs you', done: 'Done' }[state];
}

function spinnerVerb(s: SessionRecord, now: number): string {
  const n = SPINNER_VERBS.length;
  const seed = Math.floor(s.workStart / 1000) % n;
  const step = Math.floor(Math.max(0, now - s.since) / 3200);
  return SPINNER_VERBS[(seed + step * 11) % n];
}

export function buildView(s: SessionRecord | null, effective: PetState, now: number, sessionCount: number, doneText: string | null): PetView {
  let title = 'Ready';
  let detail = 'Waiting for your prompt';
  if (s && effective === 'working') {
    title = spinnerVerb(s, now);
    detail = `${actionText(s.tool, s.detail)} · ${formatDuration(now - s.workStart)}`;
  } else if (s && effective === 'waiting') {
    title = 'Needs you';
    detail = s.request || 'Claude needs your input';
  } else if (s && effective === 'done') {
    title = 'Done';
    detail = doneText || 'All finished';
  }
  const where = s ? [s.project, s.branch].filter(Boolean).join(' · ') : '';
  const full = [`${title} · ${detail}`, where].filter(Boolean).join('\n');
  return { mood: effective, title, detail, full, since: s ? s.since : 0, sessionCount, project: s?.project ?? '' };
}

export function sessionLabel(s: SessionRecord, effective: PetState): string {
  return [s.project || 'Session', s.branch, stateLabel(effective)].filter(Boolean).join(' · ');
}
