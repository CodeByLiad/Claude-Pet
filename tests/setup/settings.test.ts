import { describe, expect, it } from 'vitest';
import { HOOK_EVENTS, addPetHooks, hookCommand, removePetHooks, uninstallSettings } from '../../src/setup/settings';

const hookPath = 'C:\\Users\\me\\.claude\\claude-pet\\hook.js';
const statusLinePath = 'C:\\Users\\me\\.claude\\claude-pet\\statusline.js';
const other = { hooks: [{ type: 'command', command: 'my-other-hook' }] };

describe('settings merge', () => {
  it('quotes the hook path with forward slashes', () => {
    expect(hookCommand(hookPath)).toBe('node "C:/Users/me/.claude/claude-pet/hook.js"');
  });
  it('adds one entry per event, with matchers, keeping other hooks and settings', () => {
    const s = addPetHooks({ model: 'opus', hooks: { Stop: [other] } }, hookPath) as any;
    expect(s.model).toBe('opus');
    for (const { event, matcher } of HOOK_EVENTS) {
      const groups = s.hooks[event];
      const pet = groups.filter((g: any) => g.hooks[0].command.includes('claude-pet/hook.js'));
      expect(pet).toHaveLength(1);
      expect(pet[0].matcher).toBe(matcher);
      expect(pet[0].hooks[0]).toEqual({ type: 'command', command: hookCommand(hookPath), timeout: event === 'SessionStart' ? 15 : 5 });
    }
    expect(s.hooks.Stop[0]).toEqual(other);
  });
  it('does not duplicate entries when run again', () => {
    const once = addPetHooks({}, hookPath);
    expect(addPetHooks(once, hookPath)).toEqual(once);
  });
  it('removes only its own entries and drops empty events', () => {
    const s = removePetHooks(addPetHooks({ hooks: { Stop: [other] } }, hookPath)) as any;
    expect(s.hooks).toEqual({ Stop: [other] });
    expect(removePetHooks(addPetHooks({}, hookPath))).toEqual({});
  });
  it('does not mutate its input', () => {
    const input = { hooks: { Stop: [other] } };
    const copy = JSON.parse(JSON.stringify(input));
    addPetHooks(input, hookPath);
    expect(input).toEqual(copy);
  });
});

describe('SessionStart timeout and uninstall', () => {
  it('gives SessionStart 15 seconds and the other events 5', () => {
    const s = addPetHooks({}, hookPath) as any;
    expect(s.hooks.SessionStart[0].hooks[0].timeout).toBe(15);
    expect(s.hooks.Stop[0].hooks[0].timeout).toBe(5);
  });
  it('uninstallSettings returns null when there is no file or nothing changes', () => {
    expect(uninstallSettings(null, null, statusLinePath)).toBeNull();
    expect(uninstallSettings({ model: 'opus' }, null, statusLinePath)).toBeNull();
    expect(uninstallSettings(addPetHooks({ model: 'opus' }, hookPath), null, statusLinePath)).toEqual({ model: 'opus' });
  });
});
