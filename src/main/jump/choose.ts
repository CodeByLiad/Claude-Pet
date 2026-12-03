export interface WinInfo { handle: unknown; pid: number }

/**
 * What a console attach to claudePid reveals. `owner` is the real app window when the console is a
 * pseudo window (Windows Terminal); `window` is the console window itself (classic conhost).
 * `null` as a whole means the attach failed, e.g. claude.exe runs inside the desktop app.
 */
export interface ConsoleProbe { owner: WinInfo | null; window: WinInfo | null; windowVisible: boolean }

export interface TargetDeps {
  probeConsole(pid: number): ConsoleProbe | null;
  /** Visible, unowned, titled top-level windows. Only called when the console path yields nothing. */
  listWindows(): WinInfo[];
  /** True for pids that must end the chain walk and never own a picked window (explorer.exe). */
  isShellPid(pid: number): boolean;
}

export function chooseWindow(chain: number[], windows: WinInfo[]): WinInfo | null {
  for (const pid of chain) {
    const w = windows.find((x) => x.pid === pid);
    if (w) return w;
  }
  return null;
}

/**
 * Decide which window to focus for a session.
 * 1. Console of claudePid: its owner (Windows Terminal), else its visible console window (conhost).
 * 2. Otherwise walk the pidChain nearest-first, stopping at the first shell pid (explorer.exe).
 */
export function chooseTarget(chain: number[], claudePid: number | null, deps: TargetDeps): WinInfo | null {
  if (claudePid !== null) {
    const probe = deps.probeConsole(claudePid);
    if (probe) {
      if (probe.owner) return probe.owner;
      if (probe.window && probe.windowVisible) return probe.window;
    }
  }
  const walk: number[] = [];
  for (const pid of chain) {
    if (deps.isShellPid(pid)) break;
    walk.push(pid);
  }
  return walk.length ? chooseWindow(walk, deps.listWindows()) : null;
}
