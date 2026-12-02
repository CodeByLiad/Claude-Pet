import { describe, expect, it } from 'vitest';
import { addPetStatusLine, removePetStatusLine, uninstallSettings, addPetHooks, statusLineCommand } from '../../src/setup/settings';

const slPath = 'C:\\Users\\me\\.claude\\claude-pet\\statusline.js';
const ours = { type: 'command', command: statusLineCommand(slPath) };

describe('status line merge', () => {
  it('quotes the status line path with forward slashes', () => {
    expect(statusLineCommand(slPath)).toBe('node "C:/Users/me/.claude/claude-pet/statusline.js"');
  });

  it('wraps an existing status line, saving its command and keeping other keys', () => {
    const before = { model: 'opus', statusLine: { type: 'command', command: 'my-line --x', padding: 2, refreshInterval: 5 } };
    const r = addPetStatusLine(before, slPath);
    expect(r.original).toBe('my-line --x');
    expect(r.settings.model).toBe('opus');
    expect(r.settings.statusLine).toEqual({ type: 'command', command: statusLineCommand(slPath), padding: 2, refreshInterval: 5 });
    expect(before.statusLine.command).toBe('my-line --x');
  });

  it('installs ours with no original when there is no status line', () => {
    const r = addPetStatusLine({ model: 'opus' }, slPath);
    expect(r.original).toBeNull();
    expect(r.settings).toEqual({ model: 'opus', statusLine: ours });
  });

  it('is idempotent: re-adding does not wrap ours and reports no original to save', () => {
    const once = addPetStatusLine({ statusLine: { type: 'command', command: 'my-line' } }, slPath);
    const twice = addPetStatusLine(once.settings, slPath);
    expect(twice.original).toBeNull();
    expect(twice.settings).toEqual(once.settings);
    expect(JSON.stringify(twice.settings).match(/statusline\.js/g)).toHaveLength(1);
    expect((twice.settings.statusLine as any).command).toBe(statusLineCommand(slPath));
  });

  it('restores the original command on remove', () => {
    const added = addPetStatusLine({ statusLine: { type: 'command', command: 'my-line', padding: 1 } }, slPath);
    expect(removePetStatusLine(added.settings, 'my-line')).toEqual({ statusLine: { type: 'command', command: 'my-line', padding: 1 } });
  });

  it('deletes statusLine on remove when ours had no original', () => {
    const added = addPetStatusLine({ model: 'opus' }, slPath);
    expect(removePetStatusLine(added.settings, null)).toEqual({ model: 'opus' });
  });

  it('leaves a status line that is not ours alone on remove', () => {
    const s = { statusLine: { type: 'command', command: 'my-line' } };
    expect(removePetStatusLine(s, 'my-line')).toEqual(s);
    expect(removePetStatusLine({ model: 'x' }, null)).toEqual({ model: 'x' });
  });

  it('uninstallSettings restores the status line alongside the hooks', () => {
    const installed = addPetHooks(addPetStatusLine({ statusLine: { type: 'command', command: 'my-line' } }, slPath).settings, 'C:\\x\\claude-pet\\hook.js');
    expect(uninstallSettings(installed, 'my-line')).toEqual({ statusLine: { type: 'command', command: 'my-line' } });
  });
});
