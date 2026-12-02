import type { SessionRecord } from '../../shared/types';
import { chooseWindow } from './choose';

export async function jumpTo(session: SessionRecord): Promise<boolean> {
  try {
    if (process.platform === 'win32') {
      const { focusWindow, listWindows } = await import('./windows');
      const win = chooseWindow(session.pidChain, listWindows());
      return win ? focusWindow(win.handle) : false;
    }
    if (process.platform === 'darwin') {
      const { focusChainMac } = await import('./mac');
      return focusChainMac(session.pidChain);
    }
  } catch {
    return false;
  }
  return false;
}
