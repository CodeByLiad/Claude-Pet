import koffi from 'koffi';
import type { WinInfo } from './choose';

const user32 = koffi.load('user32.dll');
const EnumWindowsProc = koffi.proto('bool __stdcall EnumWindowsProc(void *hwnd, intptr_t lParam)');
const EnumWindows = user32.func('bool __stdcall EnumWindows(EnumWindowsProc *cb, intptr_t lParam)');
const GetWindowThreadProcessId = user32.func('uint32_t __stdcall GetWindowThreadProcessId(void *hwnd, _Out_ uint32_t *pid)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(void *hwnd)');
const GetWindow = user32.func('void * __stdcall GetWindow(void *hwnd, uint32_t cmd)');
const GetWindowTextLengthW = user32.func('int __stdcall GetWindowTextLengthW(void *hwnd)');
const IsIconic = user32.func('bool __stdcall IsIconic(void *hwnd)');
const ShowWindow = user32.func('bool __stdcall ShowWindow(void *hwnd, int cmd)');
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(void *hwnd)');
const AllowSetForegroundWindow = user32.func('bool __stdcall AllowSetForegroundWindow(uint32_t pid)');
const keybd_event = user32.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)');

const GW_OWNER = 4;
const SW_RESTORE = 9;
const VK_MENU = 0x12;
const KEYEVENTF_KEYUP = 0x2;
const ASFW_ANY = 0xffffffff;

/** Visible, unowned, titled top-level windows: the ones a user would call "the app window". */
export function listWindows(): WinInfo[] {
  const out: WinInfo[] = [];
  const cb = koffi.register((hwnd: unknown) => {
    if (IsWindowVisible(hwnd) && !GetWindow(hwnd, GW_OWNER) && GetWindowTextLengthW(hwnd) > 0) {
      const pid = [0];
      GetWindowThreadProcessId(hwnd, pid);
      out.push({ handle: hwnd, pid: pid[0] });
    }
    return true;
  }, koffi.pointer(EnumWindowsProc));
  try { EnumWindows(cb, 0); } finally { koffi.unregister(cb); }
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
