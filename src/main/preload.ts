import { contextBridge, ipcRenderer } from 'electron';
import type { PetView } from '../shared/types';

// Each member returns nothing: a returned value (such as the ipcRenderer object) would cross the context bridge.
contextBridge.exposeInMainWorld('pet', {
  onView: (cb: (view: PetView) => void) => {
    ipcRenderer.on('view', (_e, view: PetView) => cb(view));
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
