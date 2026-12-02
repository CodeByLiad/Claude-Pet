export interface WinInfo { handle: unknown; pid: number }

export function chooseWindow(chain: number[], windows: WinInfo[]): WinInfo | null {
  for (const pid of chain) {
    const w = windows.find((x) => x.pid === pid);
    if (w) return w;
  }
  return null;
}
