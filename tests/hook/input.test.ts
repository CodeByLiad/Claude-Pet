import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { readInput } from '../../src/hook/input';

describe('readInput', () => {
  it('delivers the full text on end', async () => {
    const s = new PassThrough();
    const done = vi.fn();
    readInput(s, 1024, done);
    s.write('ab'); s.end('cd');
    await new Promise((r) => s.on('end', r));
    expect(done).toHaveBeenCalledWith('abcd');
  });
  it('delivers null once when the input exceeds the cap', async () => {
    const s = new PassThrough();
    const done = vi.fn();
    readInput(s, 4, done);
    s.write('abc'); s.write('def'); s.end('g');
    await new Promise((r) => s.on('end', r));
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith(null);
  });
  it('delivers null on a stream error', () => {
    const s = new PassThrough();
    const done = vi.fn();
    readInput(s, 1024, done);
    s.emit('error', new Error('boom'));
    expect(done).toHaveBeenCalledWith(null);
  });
});
