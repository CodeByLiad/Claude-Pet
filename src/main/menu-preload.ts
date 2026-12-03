import { contextBridge, ipcRenderer } from 'electron';
import type { MenuModel } from '../shared/menu';

// Fixed channels only, and every member returns nothing so no ipcRenderer reference crosses the bridge.
contextBridge.exposeInMainWorld('menu', {
  onModel: (cb: (model: MenuModel) => void) => {
    ipcRenderer.on('menu-model', (_e, model: MenuModel) => cb(model));
  },
  jump: (id: string) => {
    ipcRenderer.send('menu-jump', id);
  },
  toggleSummaries: () => {
    ipcRenderer.send('menu-summaries');
  },
  setTheme: (theme: 'light' | 'dark') => {
    ipcRenderer.send('menu-theme', theme);
  },
  hide: () => {
    ipcRenderer.send('menu-hide');
  },
  quit: () => {
    ipcRenderer.send('menu-quit');
  },
  close: () => {
    ipcRenderer.send('menu-close');
  },
});
