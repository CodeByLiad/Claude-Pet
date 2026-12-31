import { homedir } from 'node:os';
import { join } from 'node:path';

export function petDir(home: string = homedir()): string {
  return join(home, '.claude', 'claude-pet');
}
export const sessionsDir = (home: string = homedir()): string => join(petDir(home), 'sessions');
export const settingsFile = (home: string = homedir()): string => join(petDir(home), 'settings.json');
export const summariesFile = (home: string = homedir()): string => join(petDir(home), 'summaries.json');
export const launchFile = (home: string = homedir()): string => join(petDir(home), 'app.json');
export const pidFile = (home: string = homedir()): string => join(petDir(home), 'pet.pid');
export const logFile = (home: string = homedir()): string => join(petDir(home), 'pet.log');
export const hookFile = (home: string = homedir()): string => join(petDir(home), 'hook.js');
export const usageFile = (home: string = homedir()): string => join(petDir(home), 'usage.json');
export const statusLineFile = (home: string = homedir()): string => join(petDir(home), 'statusline.js');
export const statusLineConfigFile = (home: string = homedir()): string => join(petDir(home), 'statusline.json');
