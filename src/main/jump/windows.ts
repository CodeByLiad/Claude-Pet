import koffi from 'koffi';
import type { ConsoleProbe, WinInfo } from './choose';

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');
const EnumWindowsProc = koffi.proto('bool __stdcall EnumWindowsProc(void *hwnd, intptr_t lParam)');
const EnumWindows = user32.func('bool __stdcall EnumWindows(EnumWindowsProc *cb, intptr_t lParam)');
const GetWindowThreadProcessId = user32.func('uint32_t __stdcall GetWindowThreadProcessId(void *hwnd, _Out_ uint32_t *pid)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(void *hwnd)');
const GetWindow = user32.func('void * __stdcall GetWindow(void *hwnd, uint32_t cmd)');
const GetWindowTextLengthW = user32.func('int __stdcall GetWindowTextLengthW(void *hwnd)');
const GetClassNameW = user32.func('int __stdcall GetClassNameW(void *hwnd, void *buf, int max)');
const IsIconic = user32.func('bool __stdcall IsIconic(void *hwnd)');
const ShowWindow = user32.func('bool __stdcall ShowWindow(void *hwnd, int cmd)');
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(void *hwnd)');
const AllowSetForegroundWindow = user32.func('bool __stdcall AllowSetForegroundWindow(uint32_t pid)');
const keybd_event = user32.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)');
const FreeConsole = kernel32.func('bool __stdcall FreeConsole()');
const AttachConsole = kernel32.func('bool __stdcall AttachConsole(uint32_t pid)');
const GetConsoleWindow = kernel32.func('void * __stdcall GetConsoleWindow()');

const GW_OWNER = 4;
const SW_RESTORE = 9;
const VK_MENU = 0x12;
const KEYEVENTF_KEYUP = 0x2;
const ASFW_ANY = 0xffffffff;
const CLASS_BUF_CHARS = 256;

/** Window classes owned by the Windows shell (desktop, taskbar-less wallpaper host, File Explorer). */
const SHELL_CLASSES = new Set(['Progman', 'WorkerW', 'CabinetWClass']);

function pidOf(hwnd: unknown): number {
  const pid = [0];
  GetWindowThreadProcessId(hwnd, pid);
  return pid[0];
}

function classOf(hwnd: unknown): string {
  const buf = Buffer.alloc(CLASS_BUF_CHARS * 2);
  const n = GetClassNameW(hwnd, buf, CLASS_BUF_CHARS);
  return n > 0 ? buf.toString('utf16le', 0, n * 2) : '';
}

/** Calls fn for every top-level window handle. */
function forEachTopLevel(fn: (hwnd: unknown) => void): void {
  const cb = koffi.register((hwnd: unknown) => {
    fn(hwnd);
    return true;
  }, koffi.pointer(EnumWindowsProc));
  try { EnumWindows(cb, 0); } finally { koffi.unregister(cb); }
}

/**
 * Pids of processes that own a shell window (desktop, File Explorer). The jump walk stops at these
 * so an Explorer window is never focused for a terminal session.
 */
export function shellPids(): Set<number> {
  const out = new Set<number>();
  forEachTopLevel((hwnd) => {
    if (SHELL_CLASSES.has(classOf(hwnd))) out.add(pidOf(hwnd));
  });
  return out;
}

/**
 * Probe the console attached to pid. The attach is always undone in finally.
 * Returns null when the process has no attachable console (e.g. claude.exe inside the desktop app).
 */
export function probeConsole(pid: number): ConsoleProbe | null {
  try {
    FreeConsole();
    if (!AttachConsole(pid)) return null;
    const h = GetConsoleWindow();
    if (!h) return null;
    // Windows Terminal: the console window is a pseudo window whose owner is the real terminal window.
    // Classic conhost: no owner, the console window itself is the target.
    const owner = GetWindow(h, GW_OWNER);
    return {
      owner: owner ? { handle: owner, pid: pidOf(owner) } : null,
      window: { handle: h, pid: pidOf(h) },
      windowVisible: !!IsWindowVisible(h),
    };
  } finally {
    FreeConsole();
  }
}

/**
 * Visible, unowned, titled top-level windows: the ones a user would call "the app window".
 * Shell windows (desktop, File Explorer) are excluded.
 */
export function listWindows(): WinInfo[] {
  const out: WinInfo[] = [];
  forEachTopLevel((hwnd) => {
    if (IsWindowVisible(hwnd) && !GetWindow(hwnd, GW_OWNER) && GetWindowTextLengthW(hwnd) > 0
      && !SHELL_CLASSES.has(classOf(hwnd))) {
      out.push({ handle: hwnd, pid: pidOf(hwnd) });
    }
  });
  return out;
}

export function focusWindow(hwnd: unknown): boolean {
  if (IsIconic(hwnd)) ShowWindow(hwnd, SW_RESTORE);
  AllowSetForegroundWindow(ASFW_ANY);
  if (SetForegroundWindow(hwnd)) return true;
  // Windows refuses focus changes from background apps; a synthetic Alt press lifts that lock.
  keybd_event(VK_MENU, 0, 0, 0);
  keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, 0);
  return SetForegroundWindow(hwnd);
}
