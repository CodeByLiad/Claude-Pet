import { describe, expect, it } from 'vitest';
import { parseGitOutput } from '../../src/hook/git';

describe('parseGitOutput', () => {
  it('uses the main repository name and the branch', () => {
    expect(parseGitOutput('/w/pet/src', '/w/pet\n/w/pet/.git\nrefs/heads/main\n')).toEqual({ project: 'pet', branch: 'main' });
  });
  it('names the main repository for a worktree', () => {
    expect(parseGitOutput('/w/wt', '/w/wt\n/w/pet/.git\nrefs/heads/feat/x\n')).toEqual({ project: 'pet', branch: 'feat/x' });
  });
  it('handles Windows paths, detached HEAD and no git', () => {
    expect(parseGitOutput('C:/w/pet', 'C:/w/pet\nC:/w/pet/.git\nHEAD\n')).toEqual({ project: 'pet', branch: '' });
    expect(parseGitOutput('C:\\w\\notes', '')).toEqual({ project: 'notes', branch: '' });
  });
});
