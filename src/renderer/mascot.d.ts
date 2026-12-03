export interface Bounds { x: number; y: number; w: number; h: number }
export interface MascotScene { mood: 'idle' | 'working' | 'waiting' | 'done'; t: number }
export function render(c: CanvasRenderingContext2D, bounds: Bounds, scene: MascotScene, compact: boolean): void;
export function renderFixed(c: CanvasRenderingContext2D, area: Bounds, scene: MascotScene, scale: number, ox: number, clip: Bounds): void;
