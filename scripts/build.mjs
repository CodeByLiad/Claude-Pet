import { build } from 'esbuild';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
const common = { bundle: true, sourcemap: true, logLevel: 'info' };
const targets = [
  { entryPoints: ['src/main/index.ts'], outfile: 'dist/main.js', platform: 'node', format: 'cjs', target: 'node20', external: ['electron', 'koffi'] },
  { entryPoints: ['src/main/preload.ts'], outfile: 'dist/preload.js', platform: 'node', format: 'cjs', target: 'node20', external: ['electron'] },
  { entryPoints: ['src/renderer/index.ts'], outfile: 'dist/renderer.js', platform: 'browser', format: 'iife', target: 'chrome156' },
  { entryPoints: ['src/main/menu-preload.ts'], outfile: 'dist/menu-preload.js', platform: 'node', format: 'cjs', target: 'node20', external: ['electron'] },
  { entryPoints: ['src/menu/index.ts'], outfile: 'dist/menu.js', platform: 'browser', format: 'iife', target: 'chrome156' },
  { entryPoints: ['src/hook/index.ts'], outfile: 'dist/hook.js', platform: 'node', format: 'cjs', target: 'node20' },
  { entryPoints: ['src/statusline/index.ts'], outfile: 'dist/statusline.js', platform: 'node', format: 'cjs', target: 'node20' },
  { entryPoints: ['src/setup/index.ts'], outfile: 'dist/setup.js', platform: 'node', format: 'cjs', target: 'node20', external: ['electron'] },
  { entryPoints: ['scripts/shots/index.ts'], outfile: 'dist/shots.js', platform: 'node', format: 'cjs', target: 'node20', external: ['electron'] },
];
for (const t of targets) {
  if (existsSync(t.entryPoints[0])) await build({ ...common, ...t });
}
if (existsSync('src/renderer/index.html')) copyFileSync('src/renderer/index.html', 'dist/index.html');
if (existsSync('src/menu/index.html')) copyFileSync('src/menu/index.html', 'dist/menu.html');
