import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { hookFile, launchFile, petDir, statusLineConfigFile, statusLineFile } from '../shared/paths';
import { readOriginalStatusLine } from '../statusline/run';
import { addPetHooks, addPetStatusLine, nextStatusLineConfig, uninstallSettings } from './settings';

const home = homedir();
const settingsPath = join(home, '.claude', 'settings.json');
const repoRoot = resolve(__dirname, '..');

function readSettings(): Record<string, unknown> {
  if (!existsSync(settingsPath)) return {};
  return JSON.parse(readFileSync(settingsPath, 'utf8')) as Record<string, unknown>;
}

function writeSettings(next: Record<string, unknown>): void {
  mkdirSync(join(home, '.claude'), { recursive: true });
  if (existsSync(settingsPath)) {
    const backup = `${settingsPath}.claude-pet-backup-${Date.now()}`;
    copyFileSync(settingsPath, backup);
    console.log(`Backed up settings to ${backup}`);
  }
  writeFileSync(settingsPath, JSON.stringify(next, null, 2) + '\n');
}

/**
 * In plain Node, require('electron') returns the path to the Electron binary and
 * downloads the binary first if it is missing (Electron 45 has no install script).
 * Verify the binary exists before the launch path is recorded.
 */
function electronBinary(): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const electronPath = require('electron') as unknown as string;
  if (typeof electronPath !== 'string' || !existsSync(electronPath)) {
    throw new Error('The Electron binary is missing. Run "npx install-electron --no" and try again.');
  }
  return electronPath;
}

function install(): void {
  const builtHook = join(repoRoot, 'dist', 'hook.js');
  if (!existsSync(builtHook)) throw new Error('dist/hook.js is missing. Run "npm run build" first.');
  const builtStatusLine = join(repoRoot, 'dist', 'statusline.js');
  if (!existsSync(builtStatusLine)) throw new Error('dist/statusline.js is missing. Run "npm run build" first.');
  const electronPath = electronBinary();
  mkdirSync(petDir(home), { recursive: true });
  copyFileSync(builtHook, hookFile(home));
  copyFileSync(builtStatusLine, statusLineFile(home));
  writeFileSync(launchFile(home), JSON.stringify({ command: electronPath, args: [repoRoot] }, null, 2));
  const withStatusLine = addPetStatusLine(readSettings(), statusLineFile(home));
  const savedStatusLine = nextStatusLineConfig(readOriginalStatusLine(statusLineConfigFile(home)), withStatusLine.config);
  if (savedStatusLine) writeFileSync(statusLineConfigFile(home), JSON.stringify(savedStatusLine, null, 2) + '\n');
  else rmSync(statusLineConfigFile(home), { force: true });
  writeSettings(addPetHooks(withStatusLine.settings, hookFile(home)));
  console.log('Claude Pet is installed. It opens the next time you start Claude Code.');
  console.log('To open it now: npm start');
}

function uninstall(): void {
  const original = readOriginalStatusLine(statusLineConfigFile(home));
  const next = uninstallSettings(existsSync(settingsPath) ? readSettings() : null, original, statusLineFile(home));
  if (next) writeSettings(next);
  rmSync(petDir(home), { recursive: true, force: true });
  console.log('Claude Pet hooks and files are removed. Quit the pet from its menu if it is still open.');
}

try {
  if (process.argv.includes('--uninstall')) uninstall(); else install();
} catch (e) {
  console.error(`Setup failed: ${(e as Error).message}`);
  process.exit(1);
}
