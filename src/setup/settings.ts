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
    const group: Record<string, unknown> = { hooks: [{ type: 'command', command: hookCommand(hookPath), timeout: 5 }] };
    hooks[event] = [...(hooks[event] ?? []), matcher ? { matcher, ...group } : group];
  }
  s.hooks = hooks;
  return s;
}
