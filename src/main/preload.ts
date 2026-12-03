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
});
