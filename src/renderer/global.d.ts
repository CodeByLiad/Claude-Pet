import type { PetFrame } from '../shared/types';

declare global {
  interface Window {
    pet: {
      onView(cb: (view: PetFrame) => void): void;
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
