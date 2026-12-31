import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PetLog } from '../../src/main/petlog';

let dir: string;
let file: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pet-log-')); file = join(dir, 'pet.log'); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const lines = (): string[] => readFileSync(file, 'utf8').trimEnd().split('\n');

describe('PetLog', () => {
  it('appends one timestamped line per event', () => {
    const log = new PetLog(file);
    log.write('started', 0);
    log.write('lifted', 1000);
    expect(lines()).toEqual(['1970-01-01T00:00:00.000Z started', '1970-01-01T00:00:01.000Z lifted']);
  });

  it('writes the same event at most once a minute', () => {
    const log = new PetLog(file);
    for (let t = 0; t <= 60_000; t += 2000) log.write('lifted', t);
    expect(lines()).toHaveLength(2);
  });

  it('stays small by dropping the oldest lines', () => {
    const log = new PetLog(file, 1000);
    for (let i = 0; i < 200; i++) log.write(`event ${i}`, i);
    expect(statSync(file).size).toBeLessThanOrEqual(1000);
    expect(lines().at(-1)).toMatch(/ event 199$/);
    expect(lines()[0]).toMatch(/^1970-.* event \d+$/);
  });

  it('never throws when the file cannot be written', () => {
    expect(() => new PetLog(dir).write('started', 0)).not.toThrow();
  });
});
