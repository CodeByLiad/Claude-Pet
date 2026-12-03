import { describe, expect, it } from 'vitest';
import { renderFixed } from '../../src/renderer/mascot';
import { MASCOT_SCALE } from '../../src/renderer/layout';

function recorder() {
  const calls: Array<[string, number[]]> = [];
  const target: Record<string, unknown> = {};
  const proxy: unknown = new Proxy(target, {
    get: (_t, k: string) => (...a: number[]) => { calls.push([k, a]); },
    set: () => true,
  });
  return { c: proxy as CanvasRenderingContext2D, calls };
}

describe('renderFixed', () => {
  const area = { x: 20, y: 50, w: 116, h: 60 };
  const clip = { x: 10, y: 0, w: 200, h: 120 };
  const moods = ['idle', 'working', 'waiting', 'done'] as const;
  for (const t of [0, 1.3, 5, 9]) {
    it(`uses the same origin and scale in every mood at t=${t}`, () => {
      const seen = moods.map((mood) => {
        const { c, calls } = recorder();
        renderFixed(c, area, { mood, t }, MASCOT_SCALE, 6, clip);
        return [calls.find((x) => x[0] === 'translate')![1], calls.find((x) => x[0] === 'scale')![1]];
      });
      for (const s of seen) expect(s).toEqual(seen[0]);
      expect(seen[0][1]).toEqual([MASCOT_SCALE, MASCOT_SCALE]);
    });
  }
});
