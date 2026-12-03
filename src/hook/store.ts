import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isSessionRecord } from '../shared/session';
import type { SessionRecord } from '../shared/types';

export function safeId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '') || 'default';
}

export function readRecord(dir: string, id: string): SessionRecord | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(dir, `${safeId(id)}.json`), 'utf8'));
    return isSessionRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeRecord(dir: string, rec: SessionRecord): void {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${safeId(rec.sessionId)}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(rec));
    renameSync(tmp, file);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}

export function deleteRecord(dir: string, id: string): void {
  rmSync(join(dir, `${safeId(id)}.json`), { force: true });
}
