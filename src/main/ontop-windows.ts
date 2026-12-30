import koffi from 'koffi';
import type { ZOrder } from './ontop';

// Handles are passed as intptr_t, so they stay plain numbers (window handles fit in 32 bits).
const user32 = koffi.load('user32.dll');
const GetWindow = user32.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t cmd)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)');
const GetWindowLongW = user32.func('int32_t __stdcall GetWindowLongW(intptr_t hwnd, int index)');

const GW_HWNDPREV = 3;
const GWL_EXSTYLE = -20;
const WS_EX_TOPMOST = 0x8;

export const windowsZOrder: ZOrder = {
  above: (h) => Number(GetWindow(h, GW_HWNDPREV)),
  visible: (h) => IsWindowVisible(h) as boolean,
  topmost: (h) => ((GetWindowLongW(h, GWL_EXSTYLE) as number) & WS_EX_TOPMOST) !== 0,
};

/** The window handle inside Electron's getNativeWindowHandle() buffer. */
export function handleOf(buf: Buffer): number {
  return buf.length >= 8 ? Number(buf.readBigInt64LE(0)) : buf.readInt32LE(0);
}
