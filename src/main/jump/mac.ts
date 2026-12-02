import { execFile } from 'node:child_process';

function activate(pid: number): Promise<boolean> {
  // Only a safe integer may reach the AppleScript text; anything else is refused outright.
  if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid <= 0) return Promise.resolve(false);
  const script = `tell application "System Events" to set frontmost of (first process whose unix id is ${pid} and background only is false) to true`;
  return new Promise((resolve) => {
    execFile('osascript', ['-e', script], { timeout: 3000 }, (err) => resolve(!err));
  });
}

/** Activates the nearest ancestor that is a regular (foreground) app. Untested on the dev machine. */
export async function focusChainMac(chain: number[]): Promise<boolean> {
  for (const pid of chain) {
    if (await activate(pid)) return true;
  }
  return false;
}
