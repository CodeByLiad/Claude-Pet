import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { resolve } from 'node:path';

const baseName = (p: string): string => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? '';

export function parseGitOutput(cwd: string, out: string): { project: string; branch: string } {
  const [top = '', common = '', ref = ''] = out.split(/\r?\n/).map((l) => l.trim());
  let project = baseName(top) || baseName(cwd);
  if (/[\\/]\.git$/.test(common)) project = baseName(common.replace(/[\\/]\.git$/, '')) || project;
  const branch = ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : '';
  return { project, branch };
}

export function gitInfo(cwd: string): { project: string; branch: string } {
  if (!cwd) return parseGitOutput(cwd, '');
  let out = '';
  try {
    // Windows looks for git.exe in the child's working folder first, so that must not be the project.
    out = execFileSync('git', ['-C', resolve(cwd), 'rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir', '--symbolic-full-name', 'HEAD'], {
      cwd: homedir(), encoding: 'utf8', timeout: 1500, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, GIT_DIR: undefined, GIT_WORK_TREE: undefined },
    });
  } catch { out = ''; }
  return parseGitOutput(cwd, out);
}
