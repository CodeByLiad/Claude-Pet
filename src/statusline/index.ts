import { homedir } from 'node:os';
import { statusLineConfigFile, statusLineFile, usageFile } from '../shared/paths';
import { readCappedText, runStatusLine, STDIN_CAP_BYTES } from './run';

// Entry point: Claude Code runs `node statusline.js` and pipes its status JSON on stdin.
async function main(): Promise<void> {
  const home = homedir();
  const input = await readCappedText(process.stdin, STDIN_CAP_BYTES);
  await runStatusLine(input, {
    usageFile: usageFile(home),
    configFile: statusLineConfigFile(home),
    statusLinePath: statusLineFile(home),
  });
}

main()
  .catch(() => undefined)
  .finally(() => {
    process.exitCode = 0;
  });
