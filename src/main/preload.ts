import { contextBridge, ipcRenderer } from 'electron';
import type { PetFrame } from '../shared/types';

// Each member returns nothing: a returned value (such as the ipcRenderer object) would cross the context bridge.
contextBridge.exposeInMainWorld('pet', {
  onView: (cb: (view: PetFrame) => void) => {
    ipcRenderer.on('view', (_e, view: PetFrame) => cb(view));
  },
  setInteractive: (on: boolean) => {
    ipcRenderer.send('interactive', on);
  },
  dragStart: () => {
    ipcRenderer.send('drag-start');
  },
  dragMove: () => {
    ipcRenderer.send('drag-move');
  },
  dragEnd: () => {
    ipcRenderer.send('drag-end');
  },
  click: () => {
    ipcRenderer.send('click');
  },
  menu: () => {
    ipcRenderer.send('menu');
  },
  // The card rect in window coordinates. Main validates it; only the four numbers cross the bridge.
  cardRect: (r: { x: number; y: number; w: number; h: number }) => {
    ipcRenderer.send('card-rect', { x: r.x, y: r.y, w: r.w, h: r.h });
  },
  // Paint heartbeat from the animation loop, so main can notice a window that stopped drawing.
  alive: () => {
    ipcRenderer.send('alive');
  },
});
