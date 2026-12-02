import type { PetState } from './types';
import type { Theme } from './theme';

export interface MenuSession { id: string; project: string; branch: string; state: PetState; active: boolean }
export interface MenuModel { theme: Theme; summaries: boolean; sessions: MenuSession[] }
