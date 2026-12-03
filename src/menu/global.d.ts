import type { MenuModel } from '../shared/menu';
import type { Theme } from '../shared/theme';

declare global {
  interface Window {
    menu: {
      onModel(cb: (model: MenuModel) => void): void;
      jump(id: string): void;
      toggleSummaries(): void;
      setTheme(theme: Theme): void;
      hide(): void;
      quit(): void;
      close(): void;
    };
  }
}
export {};
