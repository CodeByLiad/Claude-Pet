import { win32 } from 'node:path';

/**
 * Full path of a tool that ships with Windows. A bare name would first look in the current folder, which
 * for the hook and the status line is the user's project, and could run a same-named program from there.
 */
export function system32(tool: string, root: string | undefined = process.env.SystemRoot): string {
  return win32.join(root || 'C:\\Windows', 'System32', tool);
}

export const POWERSHELL = system32('WindowsPowerShell\\v1.0\\powershell.exe');
