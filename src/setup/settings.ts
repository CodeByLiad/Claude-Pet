import { hookFile } from '../shared/paths';

/** Marks the pet's own hook entries: the last two path parts of the installed hook. */
export const HOOK_MARK = hookFile('/').replace(/\\/g, '/').split('/').slice(-2).join('/');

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

/** A status line object as Claude Code stores it. `command` is the part that runs. */
export type SavedStatusLine = Record<string, unknown> & { command: string };
type StatusLine = Record<string, unknown> & { command?: unknown };

/** What install must do with statusline.json: save this object, delete it, or leave it alone. */
export type StatusLineConfigChange = { kind: 'write'; original: SavedStatusLine } | { kind: 'delete' } | { kind: 'keep' };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function statusLineCommand(statusLinePath: string): string {
  return `node "${statusLinePath.replace(/\\/g, '/')}"`;
}

/** True when `command` is exactly the command we write for `statusLinePath`, after path normalisation. */
export function isPetCommand(command: unknown, statusLinePath: string): boolean {
  return typeof command === 'string' && command.trim().replace(/\\/g, '/') === statusLineCommand(statusLinePath);
}

/** Detects the pet's own status line by its exact command. */
export const isPetStatusLine = (sl: unknown, statusLinePath: string): boolean =>
  isObject(sl) && isPetCommand(sl.command, statusLinePath);

const isSavable = (sl: StatusLine): sl is SavedStatusLine => typeof sl.command === 'string' && sl.command.trim() !== '';

/**
 * Points statusLine at the pet's script and says what to do with the saved original.
 * Other keys are kept. The original is the whole user object, so restore can be exact.
 */
export function addPetStatusLine(
  settings: Record<string, unknown>,
  statusLinePath: string,
): { settings: Record<string, unknown>; config: StatusLineConfigChange } {
  const s = JSON.parse(JSON.stringify(settings)) as Record<string, unknown>;
  const current: StatusLine | null = isObject(s.statusLine) ? (s.statusLine as StatusLine) : null;
  s.statusLine = { ...(current ?? {}), type: 'command', command: statusLineCommand(statusLinePath) };
  if (current && isPetCommand(current.command, statusLinePath)) return { settings: s, config: { kind: 'keep' } };
  if (current && isSavable(current)) return { settings: s, config: { kind: 'write', original: JSON.parse(JSON.stringify(current)) as SavedStatusLine } };
  return { settings: s, config: { kind: 'delete' } };
}

/** The statusline.json content after an install decision: the new original, the old one, or none. */
export function nextStatusLineConfig(current: SavedStatusLine | null, change: StatusLineConfigChange): SavedStatusLine | null {
  if (change.kind === 'write') return change.original;
  if (change.kind === 'delete') return null;
  return current;
}

/**
 * Restores the user's saved status line when ours is in place, or deletes it when there was none.
 * A legacy {command}-only save keeps the other keys on the entry, as before.
 */
export function removePetStatusLine(
  settings: Record<string, unknown>,
  original: SavedStatusLine | null,
  statusLinePath: string,
): Record<string, unknown> {
  const s = JSON.parse(JSON.stringify(settings)) as Record<string, unknown>;
  if (!isPetStatusLine(s.statusLine, statusLinePath)) return s;
  if (!original) {
    delete s.statusLine;
  } else if (Object.keys(original).length === 1) {
    s.statusLine = { ...(s.statusLine as StatusLine), command: original.command };
  } else {
    s.statusLine = JSON.parse(JSON.stringify(original)) as SavedStatusLine;
  }
  return s;
}

/**
 * Settings after removing the pet's hooks and status line, or null when there is no file or
 * nothing would change. `statusLineOriginal` is the user's status line saved at install, if any.
 */
export function uninstallSettings(
  existing: Record<string, unknown> | null,
  statusLineOriginal: SavedStatusLine | null,
  statusLinePath: string,
): Record<string, unknown> | null {
  if (!existing) return null;
  const next = removePetHooks(removePetStatusLine(existing, statusLineOriginal, statusLinePath));
  return JSON.stringify(next) === JSON.stringify(existing) ? null : next;
}
