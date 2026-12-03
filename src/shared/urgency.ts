import type { PetState, SessionRecord } from './types';

export const DONE_FRESH_MS = 10 * 60_000;
export const STALE_MS = 24 * 60 * 60_000;
export type SeenMap = Record<string, number>;

const RANK: Record<PetState, number> = { waiting: 3, done: 2, working: 1, ready: 0 };

export function effectiveState(s: SessionRecord, now: number, seen: SeenMap): PetState {
  if (s.state !== 'done') return s.state;
  const seenAt = seen[s.sessionId] ?? 0;
  if (now - s.since > DONE_FRESH_MS || seenAt >= s.since) return 'ready';
  return 'done';
}

export function isStale(s: SessionRecord, now: number, isAlive: (pid: number) => boolean): boolean {
  if (now - s.updated > STALE_MS) return true;
  return s.claudePid !== null && !isAlive(s.claudePid);
}

export function pickMostUrgent(sessions: SessionRecord[], now: number, seen: SeenMap): SessionRecord | null {
  let best: SessionRecord | null = null;
  let bestRank = -1;
  for (const s of sessions) {
    const r = RANK[effectiveState(s, now, seen)];
    if (r > bestRank || (r === bestRank && best && s.updated > best.updated)) {
      best = s;
      bestRank = r;
    }
  }
  return best;
}
