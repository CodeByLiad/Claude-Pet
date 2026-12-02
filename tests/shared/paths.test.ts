import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { hookFile, launchFile, petDir, pidFile, sessionsDir, settingsFile, summariesFile } from '../../src/shared/paths';

const home = join('/', 'home', 'u');

describe('paths', () => {
  it('puts everything under ~/.claude/claude-pet', () => {
    expect(petDir(home)).toBe(join(home, '.claude', 'claude-pet'));
    expect(sessionsDir(home)).toBe(join(home, '.claude', 'claude-pet', 'sessions'));
    expect(settingsFile(home)).toBe(join(petDir(home), 'settings.json'));
    expect(summariesFile(home)).toBe(join(petDir(home), 'summaries.json'));
    expect(launchFile(home)).toBe(join(petDir(home), 'app.json'));
    expect(pidFile(home)).toBe(join(petDir(home), 'pet.pid'));
    expect(hookFile(home)).toBe(join(petDir(home), 'hook.js'));
  });

  it('is the only source of the state directory name', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      if (!existsSync(dir)) return;
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.ts')) files.push(p);
      }
    };
    for (const dir of ['src/hook', 'src/main', 'src/setup', 'src/renderer']) walk(dir);
    for (const f of files) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/['"`]claude-pet['"`/]/);
    }
  });
});
