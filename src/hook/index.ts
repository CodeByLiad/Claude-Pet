import { homedir } from 'node:os';
import { gitInfo } from './git';
import { maybeLaunchPet } from './launch';
import { readProcessTable } from './process';
import { runHook } from './run';

// Silent on stdout, never fails Claude Code: every path ends in exit code 0.
let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { raw += chunk; });
process.stdin.on('end', () => {
  try {
    runHook(raw, {
      home: homedir(), now: Date.now(), env: process.env, startPid: process.ppid, platform: process.platform,
      readProcs: readProcessTable, gitInfo, launch: maybeLaunchPet,
    });
  } catch { /* never break Claude Code */ }
  process.exit(0);
});
