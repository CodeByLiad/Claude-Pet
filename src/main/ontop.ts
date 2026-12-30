/** Read access to the desktop's front-to-back window order. Handles are numbers; 0 means "no window". */
export interface ZOrder {
  above(hwnd: number): number;
  visible(hwnd: number): boolean;
  topmost(hwnd: number): boolean;
}

/**
 * True when a visible normal window is in front of hwnd. An always-on-top window should never be behind
 * a normal one, but Windows can leave the pet there while it still has its always-on-top flag.
 * Other always-on-top windows in front are fine. The limit ends the walk if the order changes under it.
 */
export function isBuried(hwnd: number, z: ZOrder, limit = 2000): boolean {
  let h = hwnd;
  for (let i = 0; i < limit; i++) {
    h = z.above(h);
    if (!h) return false;
    if (z.visible(h) && !z.topmost(h)) return true;
  }
  return false;
}
