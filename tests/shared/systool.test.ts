import { describe, expect, it } from 'vitest';
import { system32 } from '../../src/shared/systool';

describe('system32', () => {
  it('gives the full path of a Windows tool', () => {
    expect(system32('taskkill.exe', 'D:\\Win')).toBe('D:\\Win\\System32\\taskkill.exe');
    expect(system32('a\\b.exe', '')).toBe('C:\\Windows\\System32\\a\\b.exe');
  });
});
