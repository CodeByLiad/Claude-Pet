import { homedir } from 'node:os';
import { gitInfo } from './git';
import { readInput } from './input';
import { maybeLaunchPet } from './launch';
import { readProcessTable } from './process';
import { runHook } from './run';

const MAX_INPUT_BYTES = 1024 * 1024;

// Silent on stdout, never fails Claude Code: every path ends in exit code 0.
process.on('uncaughtException', () => process.exit(0));
readInput(process.stdin, MAX_INPUT_BYTES, (raw) => {
  try {
    if (raw !== null) {
      runHook(raw, {
        home: homedir(), now: Date.now(), env: process.env, startPid: process.ppid, platform: process.platform,
        readProcs: readProcessTable, gitInfo, launch: maybeLaunchPet,
      });
    }
  } catch { /* never break Claude Code */ }
  process.exit(0);
});
