import { basename } from 'node:path';
import { hookFile, petDir, statusLineFile } from '../shared/paths';

/** Marks the pet's own hook entries: the last two path parts of the installed hook. */
export const HOOK_MARK = hookFile('/').replace(/\\/g, '/').split('/').slice(-2).join('/');

/** Marks the pet's own status line: the pet directory name and the script name, both from paths.ts. */
const STATUSLINE_MARKS = [basename(petDir('/')), basename(statusLineFile('/'))];

export const HOOK_EVENTS: { event: string; matcher?: string }[] = [
  { event: 'SessionStart' },
  { event: 'UserPromptSubmit' },
  { event: 'PreToolUse', matcher: '*' },
  { event: 'PostToolUse', matcher: '*' },
  { event: 'Notification', matcher: 'permission_prompt' },
  { event: 'Stop' },
  { event: 'SessionEnd' },
];

type Group = { matcher?: string; hooks?: { command?: string }[] };

export function hookCommand(hookPath: string): string {
  return `node "${hookPath.replace(/\\/g, '/')}"`;
}

const isPet = (g: Group): boolean => (g.hooks ?? []).some((h) => (h.command ?? '').includes(HOOK_MARK));

export function removePetHooks(settings: Record<string, unknown>): Record<string, unknown> {
  const s = JSON.parse(JSON.stringify(settings)) as Record<string, unknown>;
  const hooks = (s.hooks ?? {}) as Record<string, Group[]>;
  for (const ev of Object.keys(hooks)) {
    hooks[ev] = (hooks[ev] ?? []).filter((g) => !isPet(g));
    if (hooks[ev].length === 0) delete hooks[ev];
  }
  if (Object.keys(hooks).length === 0) delete s.hooks; else s.hooks = hooks;
  return s;
}

export function addPetHooks(settings: Record<string, unknown>, hookPath: string): Record<string, unknown> {
  const s = removePetHooks(settings);
  const hooks = (s.hooks ?? {}) as Record<string, Group[]>;
  for (const { event, matcher } of HOOK_EVENTS) {
    const group: Record<string, unknown> = { hooks: [{ type: 'command', command: hookCommand(hookPath), timeout: event === 'SessionStart' ? 15 : 5 }] };
    hooks[event] = [...(hooks[event] ?? []), matcher ? { matcher, ...group } : group];
  }
  s.hooks = hooks;
  return s;
}

type StatusLine = Record<string, unknown> & { command?: unknown };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function statusLineCommand(statusLinePath: string): string {
  return `node "${statusLinePath.replace(/\\/g, '/')}"`;
}

/** Detects the pet's own status line by its command: it contains both markers. */
export const isPetStatusLine = (sl: unknown): boolean => {
  const command = isObject(sl) ? sl.command : undefined;
  return typeof command === 'string' && STATUSLINE_MARKS.every((mark) => command.includes(mark));
};

/**
 * Points statusLine at the pet's script. `original` is the user's own command to save, or null
 * when there is nothing new to save (no statusLine, or it is already ours). Other keys are kept.
 */
export function addPetStatusLine(
  settings: Record<string, unknown>,
  statusLinePath: string,
): { settings: Record<string, unknown>; original: string | null } {
  const s = JSON.parse(JSON.stringify(settings)) as Record<string, unknown>;
  const current = isObject(s.statusLine) ? (s.statusLine as StatusLine) : {};
  if (isPetStatusLine(current)) {
    s.statusLine = { ...current, type: 'command', command: statusLineCommand(statusLinePath) };
    return { settings: s, original: null };
  }
  const original = typeof current.command === 'string' && current.command.trim() !== '' ? current.command : null;
  s.statusLine = { ...current, type: 'command', command: statusLineCommand(statusLinePath) };
  return { settings: s, original };
}

/** Restores the user's command when the status line is ours, or deletes it when there was none. */
export function removePetStatusLine(settings: Record<string, unknown>, original: string | null): Record<string, unknown> {
  const s = JSON.parse(JSON.stringify(settings)) as Record<string, unknown>;
  if (!isPetStatusLine(s.statusLine)) return s;
  if (original) s.statusLine = { ...(s.statusLine as StatusLine), command: original };
  else delete s.statusLine;
  return s;
}

/**
 * Settings after removing the pet's hooks and status line, or null when there is no file or
 * nothing would change. `statusLineOriginal` is the user's command saved at install, if any.
 */
export function uninstallSettings(
  existing: Record<string, unknown> | null,
  statusLineOriginal: string | null = null,
): Record<string, unknown> | null {
  if (!existing) return null;
  const next = removePetHooks(removePetStatusLine(existing, statusLineOriginal));
  return JSON.stringify(next) === JSON.stringify(existing) ? null : next;
}
