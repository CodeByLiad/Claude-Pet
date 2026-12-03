import { chooseTarget } from './choose';

export async function jumpTo(pidChain: number[], claudePid: number | null): Promise<boolean> {
  try {
    if (process.platform === 'win32') {
      const { focusWindow, listWindows, probeConsole, shellPids } = await import('./windows');
      const shell = shellPids();
      const win = chooseTarget(pidChain, claudePid, {
        probeConsole,
        listWindows,
        isShellPid: (pid) => shell.has(pid),
      });
      return win ? focusWindow(win.handle) : false;
    }
    if (process.platform === 'darwin') {
      const { focusChainMac } = await import('./mac');
      return focusChainMac(pidChain);
    }
  } catch {
    return false;
  }
  return false;
}
