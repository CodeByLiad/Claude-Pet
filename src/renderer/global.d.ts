import type { PetView } from '../shared/types';

declare global {
  interface Window {
    pet: {
      onView(cb: (view: PetView) => void): void;
      setInteractive(on: boolean): void;
      dragStart(): void;
      dragMove(): void;
      dragEnd(): void;
      click(): void;
      menu(): void;
    };
  }
}
export {};
