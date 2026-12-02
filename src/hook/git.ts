import { execFileSync } from 'node:child_process';

const baseName = (p: string): string => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? '';

export function parseGitOutput(cwd: string, out: string): { project: string; branch: string } {
  const [top = '', common = '', ref = ''] = out.split(/\r?\n/).map((l) => l.trim());
  let project = baseName(top) || baseName(cwd);
  if (/[\\/]\.git$/.test(common)) project = baseName(common.replace(/[\\/]\.git$/, '')) || project;
  const branch = ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : '';
  return { project, branch };
}

export function gitInfo(cwd: string): { project: string; branch: string } {
  let out = '';
  try {
    out = execFileSync('git', ['-C', cwd, 'rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir', '--symbolic-full-name', 'HEAD'], {
      encoding: 'utf8', timeout: 1500, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, GIT_DIR: undefined, GIT_WORK_TREE: undefined },
    });
  } catch { out = ''; }
  return parseGitOutput(cwd, out);
}
