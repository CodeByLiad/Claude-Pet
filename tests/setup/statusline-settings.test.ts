import { describe, expect, it } from 'vitest';
import {
  addPetHooks,
  addPetStatusLine,
  isPetStatusLine,
  nextStatusLineConfig,
  removePetStatusLine,
  statusLineCommand,
  uninstallSettings,
  type SavedStatusLine,
} from '../../src/setup/settings';

const slPath = 'C:\\Users\\me\\.claude\\claude-pet\\statusline.js';
const ours = { type: 'command', command: statusLineCommand(slPath) };
const A: SavedStatusLine = { type: 'command', command: 'my-line --x', padding: 2, refreshInterval: 5 };

/** Runs the install decision and applies its statusline.json change, like setup does. */
function install(settings: Record<string, unknown>, file: SavedStatusLine | null): { settings: Record<string, unknown>; file: SavedStatusLine | null } {
  const r = addPetStatusLine(settings, slPath);
  return { settings: r.settings, file: nextStatusLineConfig(file, r.config) };
}

describe('status line merge', () => {
  it('quotes the status line path with forward slashes', () => {
    expect(statusLineCommand(slPath)).toBe('node "C:/Users/me/.claude/claude-pet/statusline.js"');
  });

  it('wraps an existing status line, saving the whole object and keeping other keys', () => {
    const before = { model: 'opus', statusLine: { ...A } };
    const r = addPetStatusLine(before, slPath);
    expect(r.config).toEqual({ kind: 'write', original: A });
    expect(r.settings.model).toBe('opus');
    expect(r.settings.statusLine).toEqual({ ...A, command: statusLineCommand(slPath) });
    expect(before.statusLine.command).toBe('my-line --x');
  });

  it('installs ours with nothing to save when there is no status line', () => {
    const r = addPetStatusLine({ model: 'opus' }, slPath);
    expect(r.config).toEqual({ kind: 'delete' });
    expect(r.settings).toEqual({ model: 'opus', statusLine: ours });
  });

  it('is idempotent: re-adding does not wrap ours and keeps the saved original', () => {
    const once = addPetStatusLine({ statusLine: { type: 'command', command: 'my-line' } }, slPath);
    const twice = addPetStatusLine(once.settings, slPath);
    expect(twice.config).toEqual({ kind: 'keep' });
    expect(twice.settings).toEqual(once.settings);
    expect(JSON.stringify(twice.settings).match(/statusline\.js/g)).toHaveLength(1);
    expect((twice.settings.statusLine as any).command).toBe(statusLineCommand(slPath));
  });

  it('restores the whole saved object on remove', () => {
    const added = addPetStatusLine({ model: 'x', statusLine: { ...A } }, slPath);
    expect(removePetStatusLine(added.settings, A, slPath)).toEqual({ model: 'x', statusLine: A });
  });

  it('restores a legacy {command}-only saved file, keeping the keys on the entry', () => {
    const added = addPetStatusLine({ statusLine: { type: 'command', command: 'my-line', padding: 1 } }, slPath);
    expect(removePetStatusLine(added.settings, { command: 'my-line' }, slPath)).toEqual({ statusLine: { type: 'command', command: 'my-line', padding: 1 } });
  });

  it('deletes statusLine on remove when ours had no original', () => {
    const added = addPetStatusLine({ model: 'opus' }, slPath);
    expect(removePetStatusLine(added.settings, null, slPath)).toEqual({ model: 'opus' });
  });

  it('leaves a status line that is not ours alone on remove', () => {
    const s = { statusLine: { type: 'command', command: 'my-line' } };
    expect(removePetStatusLine(s, { type: 'command', command: 'my-line' }, slPath)).toEqual(s);
    expect(removePetStatusLine({ model: 'x' }, null, slPath)).toEqual({ model: 'x' });
  });

  it('treats a claude-pet-tools statusline.js as the user\'s own command, not ours', () => {
    const theirs = { type: 'command', command: 'node "C:/x/claude-pet-tools/statusline.js"' };
    expect(isPetStatusLine(theirs, slPath)).toBe(false);
    const r = addPetStatusLine({ statusLine: { ...theirs } }, slPath);
    expect(r.config).toEqual({ kind: 'write', original: theirs });
  });

  it('matches our own command with backslashes and surrounding spaces', () => {
    expect(isPetStatusLine({ command: ` node "C:\\Users\\me\\.claude\\claude-pet\\statusline.js" ` }, slPath)).toBe(true);
    expect(isPetStatusLine({ command: 'node "C:/Users/me/.claude/claude-pet/statusline.js" --x' }, slPath)).toBe(false);
  });

  it('uninstallSettings restores the status line alongside the hooks', () => {
    const installed = addPetHooks(addPetStatusLine({ statusLine: { type: 'command', command: 'my-line' } }, slPath).settings, 'C:\\x\\claude-pet\\hook.js');
    expect(uninstallSettings(installed, { type: 'command', command: 'my-line' }, slPath)).toEqual({ statusLine: { type: 'command', command: 'my-line' } });
  });
});

describe('status line install and uninstall sequences', () => {
  it('install; user changes statusLine to B; install saves B', () => {
    const first = install({}, null);
    const changed = { ...first.settings, statusLine: { type: 'command', command: 'B' } };
    const second = install(changed, first.file);
    expect(second.file).toEqual({ type: 'command', command: 'B' });
  });

  it('install; user deletes statusLine; install deletes the saved file', () => {
    const first = install({ statusLine: { ...A } }, null);
    expect(first.file).toEqual(A);
    const { statusLine: _gone, ...withoutStatusLine } = first.settings;
    const second = install(withoutStatusLine, first.file);
    expect(second.file).toBeNull();
    expect(second.settings.statusLine).toEqual(ours);
  });

  it('install; uninstall restores the original', () => {
    const installed = install({ model: 'opus', statusLine: { ...A } }, null);
    expect(uninstallSettings(installed.settings, installed.file, slPath)).toEqual({ model: 'opus', statusLine: A });
  });

  it('install twice changes nothing', () => {
    const first = install({ model: 'opus', statusLine: { ...A } }, null);
    const second = install(first.settings, first.file);
    expect(second.settings).toEqual(first.settings);
    expect(second.file).toEqual(first.file);
  });
});
