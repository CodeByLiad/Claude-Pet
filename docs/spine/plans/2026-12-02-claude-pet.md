# Claude Pet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Swift Touch Bar app with an Electron desktop pet that floats above all windows, shows each Claude Code session's state and an AI summary, can be dragged anywhere, and jumps to the right session's window on click.

**Architecture:** A Node.js Claude Code hook writes one JSON file per session to `~/.claude/claude-pet/sessions/`. The Electron main process watches that folder, picks the most urgent session, builds the status text, runs AI summaries with `claude -p`, and sends a `PetView` to a transparent, always-on-top renderer window that draws the canvas mascot. Pure logic lives in `src/shared` and is unit-tested.

**Tech Stack:** Electron 45, TypeScript 5, esbuild (bundling), Vitest 5 (tests), koffi (Win32 calls for focusing windows), Node.js 22.12+.

Spec: `docs/spine/specs/2026-12-02-claude-pet-design.md`

## Global Constraints

- Platforms: Windows and macOS. Windows is tested on the dev machine; macOS code paths are written but cannot be run here.
- Framework: Electron. Language: TypeScript (`strict: true`). Tests: Vitest. Bundler: esbuild.
- Repo layout at the root: `src/shared` (types, constants, pure logic), `src/hook` (Claude Code hook), `src/main` (Electron main process), `src/renderer` (pet window), `src/setup` (install script), `tests/` (Vitest).
- State directory: `~/.claude/claude-pet/`, sessions in `~/.claude/claude-pet/sessions/`. Every path comes from `src/shared/paths.ts`; no other file hardcodes `claude-pet`.
- The hook prints nothing to stdout, always exits 0, never calls the network, and skips all work when `CLAUDE_PET_INTERNAL=1`.
- The pet never writes session files. Only the hook does.
- AI summaries run `claude -p --model haiku` with `CLAUDE_PET_INTERNAL=1`, input capped at 8,000 characters, 30 second timeout, one line of 12 words or less.
- Most urgent session: Needs you > Done > Working > Ready; ties go to the most recently updated. Done counts as Ready after the user jumped to it or 10 minutes after it finished. Sessions not updated for 24 hours, or whose Claude process is gone, are dropped.
- Keep the MIT `LICENSE` with Janelle Tan's copyright line, and credit nokzon/touchbar-claude in the README.
- Commit messages: Conventional Commits (`feat:`, `fix:`, `chore:`, `test:`, `docs:`), ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Security constraints (from `security-standard` section 1, as applicable to a local desktop app with no server, DB or tenants):**
- No secrets in code or config. The pet stores no tokens or API keys; summaries use the user's own `claude` login.
- Never build shell commands by string-concatenating untrusted input. Use `execFile` / `spawn` with argument arrays. The only `shell: true` spawn is the fixed `claude -p --model haiku` command on Windows, with the prompt passed on stdin, never on the command line.
- Treat hook stdin and session files as untrusted data: parse with try/catch, validate shape before use, sanitise `session_id` before using it in a file name.
- The renderer runs with `contextIsolation: true`, `nodeIntegration: false`, and only the narrow `window.pet` preload API.
- `settings.json` edits back the file up first and only touch the pet's own hook entries.

---

## File structure and seams

| Module | Files | Seam (interface owned by this plan) |
|---|---|---|
| Paths | `src/shared/paths.ts` | `petDir`, `sessionsDir`, `settingsFile`, `summariesFile`, `launchFile`, `pidFile`, `hookFile` |
| Types | `src/shared/types.ts` | `PetState`, `SessionRecord`, `HookInput`, `HookEvent`, `PetView` |
| Session transitions | `src/shared/session.ts` | `stateForEvent`, `describeTool`, `buildRequest`, `nextRecord`, `isSessionRecord` |
| Urgency | `src/shared/urgency.ts` | `effectiveState`, `isStale`, `pickMostUrgent`, `DONE_FRESH_MS`, `STALE_MS` |
| Status text | `src/shared/status.ts` | `SPINNER_VERBS`, `formatDuration`, `actionText`, `truncate`, `buildView`, `sessionLabel` |
| Hook | `src/hook/*.ts` | `runHook(raw, deps)`, `HookDeps`, `parseProcessTable`, `walkChain`, `pickClaudePid`, `parseGitOutput` |
| Setup | `src/setup/*.ts` | `addPetHooks`, `removePetHooks`, `hookCommand`, `HOOK_EVENTS` |
| Session watcher | `src/main/sessions.ts` | `loadSessions`, `SessionWatcher` |
| Settings and placement | `src/main/settings.ts` | `PetSettings`, `loadSettings`, `saveSettings`, `WINDOW_SIZE`, `placeWindow`, `defaultPosition` |
| Jump | `src/main/jump/*.ts` | `chooseWindow`, `jumpTo(session)` |
| Summaries | `src/main/summary/*.ts` | `parseLastTurn`, `firstLine`, `buildSummaryPrompt`, `cleanSummary`, `runSummary`, `SummaryCache` |
| Renderer | `src/renderer/*`, `src/main/preload.ts` | `window.pet` API, `wrapText`, `inside`, mascot `render` |
| App wiring | `src/main/index.ts` | none (composition root, verified manually) |

---

### Task 1: Replace the Swift app with the TypeScript scaffold and shared paths

**Files:**
- Delete: `Sources/`, `build.sh`, `install.sh`, `hooks/`
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `scripts/build.mjs`, `src/shared/paths.ts`, `tests/shared/paths.test.ts`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `petDir(home?: string): string` → `<home>/.claude/claude-pet`
  - `sessionsDir(home?: string): string` → `<petDir>/sessions`
  - `settingsFile(home?)`, `summariesFile(home?)`, `launchFile(home?)`, `pidFile(home?)`, `hookFile(home?)` → `<petDir>/settings.json`, `summaries.json`, `app.json`, `pet.pid`, `hook.js`
  - npm scripts: `build`, `start`, `test`, `typecheck`, `setup`

- [ ] **Step 1: Remove the Swift app**

```bash
git rm -r Sources build.sh install.sh hooks
```

- [ ] **Step 2: Create `package.json`**

```json
{
  "name": "claude-pet",
  "version": "0.1.0",
  "private": true,
  "description": "A desktop pet that shows what Claude Code is doing.",
  "license": "MIT",
  "main": "dist/main.js",
  "scripts": {
    "build": "node scripts/build.mjs",
    "start": "npm run build && electron .",
    "test": "vitest run",
    "typecheck": "tsc --noEmit",
    "setup": "npm run build && node dist/setup.js"
  },
  "dependencies": {
    "koffi": "^2.9.0"
  },
  "devDependencies": {
    "@types/node": "^22.10.0",
    "electron": "^45.6.0",
    "esbuild": "^0.28.2",
    "typescript": "^5.6.3",
    "vite": "^8.4.1",
    "vitest": "^5.1.2"
  },
  "allowScripts": {
    "electron": true,
    "esbuild": true,
    "koffi": true
  }
}
```

- [ ] **Step 3: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "noEmit": true,
    "isolatedModules": true,
    "allowJs": true,
    "checkJs": false,
    "lib": ["ES2022", "DOM"],
    "types": ["node"]
  },
  "include": ["src", "tests", "vitest.config.ts"]
}
```

- [ ] **Step 4: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
```

- [ ] **Step 5: Create `scripts/build.mjs`** (entries that do not exist yet are skipped, so the build works from Task 1 on)

```js
import { build } from 'esbuild';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
const common = { bundle: true, sourcemap: true, logLevel: 'info' };
const targets = [
  { entryPoints: ['src/main/index.ts'], outfile: 'dist/main.js', platform: 'node', format: 'cjs', target: 'node20', external: ['electron', 'koffi'] },
  { entryPoints: ['src/main/preload.ts'], outfile: 'dist/preload.js', platform: 'node', format: 'cjs', target: 'node20', external: ['electron'] },
  { entryPoints: ['src/renderer/index.ts'], outfile: 'dist/renderer.js', platform: 'browser', format: 'iife', target: 'chrome156' },
  { entryPoints: ['src/hook/index.ts'], outfile: 'dist/hook.js', platform: 'node', format: 'cjs', target: 'node20' },
  { entryPoints: ['src/setup/index.ts'], outfile: 'dist/setup.js', platform: 'node', format: 'cjs', target: 'node20', external: ['electron'] },
];
for (const t of targets) {
  if (existsSync(t.entryPoints[0])) await build({ ...common, ...t });
}
if (existsSync('src/renderer/index.html')) copyFileSync('src/renderer/index.html', 'dist/index.html');
```

- [ ] **Step 6: Replace `.gitignore`**

```gitignore
node_modules/
dist/
*.log
.DS_Store
```

- [ ] **Step 7: Install dependencies**

Run: `npm install`
Expected: exits 0, creates `node_modules/` and `package-lock.json`.

- [ ] **Step 8: Write the failing test `tests/shared/paths.test.ts`** (this is the config contract's boot assertion)

```ts
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { hookFile, launchFile, petDir, pidFile, sessionsDir, settingsFile, summariesFile } from '../../src/shared/paths';

const home = join('/', 'home', 'u');

describe('paths', () => {
  it('puts everything under ~/.claude/claude-pet', () => {
    expect(petDir(home)).toBe(join(home, '.claude', 'claude-pet'));
    expect(sessionsDir(home)).toBe(join(home, '.claude', 'claude-pet', 'sessions'));
    expect(settingsFile(home)).toBe(join(petDir(home), 'settings.json'));
    expect(summariesFile(home)).toBe(join(petDir(home), 'summaries.json'));
    expect(launchFile(home)).toBe(join(petDir(home), 'app.json'));
    expect(pidFile(home)).toBe(join(petDir(home), 'pet.pid'));
    expect(hookFile(home)).toBe(join(petDir(home), 'hook.js'));
  });

  it('is the only source of the state directory name', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      if (!existsSync(dir)) return;
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.ts')) files.push(p);
      }
    };
    for (const dir of ['src/hook', 'src/main', 'src/setup', 'src/renderer']) walk(dir);
    for (const f of files) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/['"`]claude-pet['"`/]/);
    }
  });
});
```

- [ ] **Step 9: Run the test to verify it fails**

Run: `npx vitest run tests/shared/paths.test.ts`
Expected: FAIL, cannot resolve `../../src/shared/paths`.

- [ ] **Step 10: Create `src/shared/paths.ts`**

```ts
import { homedir } from 'node:os';
import { join } from 'node:path';

export function petDir(home: string = homedir()): string {
  return join(home, '.claude', 'claude-pet');
}
export const sessionsDir = (home: string = homedir()): string => join(petDir(home), 'sessions');
export const settingsFile = (home: string = homedir()): string => join(petDir(home), 'settings.json');
export const summariesFile = (home: string = homedir()): string => join(petDir(home), 'summaries.json');
export const launchFile = (home: string = homedir()): string => join(petDir(home), 'app.json');
export const pidFile = (home: string = homedir()): string => join(petDir(home), 'pet.pid');
export const hookFile = (home: string = homedir()): string => join(petDir(home), 'hook.js');
```

- [ ] **Step 11: Run the tests and type check**

Run: `npx vitest run tests/shared/paths.test.ts` then `npm run typecheck`
Expected: 2 tests PASS; `tsc` exits 0.

- [ ] **Step 12: Commit**

```bash
git add -A
git commit -m "chore: replace Swift Touch Bar app with Electron TypeScript scaffold"
```

---

### Task 2: Shared types and session state transitions

**Files:**
- Create: `src/shared/types.ts`, `src/shared/session.ts`, `tests/shared/session.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces:

```ts
// src/shared/types.ts
export type PetState = 'ready' | 'working' | 'waiting' | 'done';
export type HookEvent = 'SessionStart' | 'UserPromptSubmit' | 'PreToolUse' | 'PostToolUse' | 'Notification' | 'Stop' | 'SessionEnd';
export interface HookInput { hook_event_name?: string; session_id?: string; transcript_path?: string; cwd?: string; tool_name?: string; tool_input?: Record<string, unknown>; message?: string; notification_type?: string; }
export interface SessionRecord { version: 1; sessionId: string; state: PetState; since: number; workStart: number; updated: number; tool: string; detail: string; request: string; cwd: string; project: string; branch: string; transcriptPath: string; pidChain: number[]; claudePid: number | null; }
export interface PetView { mood: PetState; title: string; detail: string; full: string; since: number; sessionCount: number; }
export interface SessionContext { project: string; branch: string; pidChain: number[]; claudePid: number | null; }

// src/shared/session.ts
export function stateForEvent(event: string, input: HookInput): PetState | 'end' | null;
export function describeTool(tool: string, input: Record<string, unknown> | undefined): string;
export function buildRequest(tool: string, detail: string, message: string | undefined): string;
export function nextRecord(prev: SessionRecord | null, sessionId: string, state: PetState, input: HookInput, now: number, ctx: SessionContext): SessionRecord;
export function isSessionRecord(x: unknown): x is SessionRecord;
```

- [ ] **Step 1: Create `src/shared/types.ts`** with exactly the type block above.

- [ ] **Step 2: Write the failing test `tests/shared/session.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { buildRequest, describeTool, isSessionRecord, nextRecord, stateForEvent } from '../../src/shared/session';
import type { SessionContext, SessionRecord } from '../../src/shared/types';

const ctx: SessionContext = { project: 'pet', branch: 'main', pidChain: [10, 20], claudePid: 20 };

describe('stateForEvent', () => {
  it('maps Claude Code events to pet states', () => {
    expect(stateForEvent('SessionStart', {})).toBe('ready');
    expect(stateForEvent('UserPromptSubmit', {})).toBe('working');
    expect(stateForEvent('PreToolUse', {})).toBe('working');
    expect(stateForEvent('PostToolUse', {})).toBe('working');
    expect(stateForEvent('Stop', {})).toBe('done');
    expect(stateForEvent('SessionEnd', {})).toBe('end');
    expect(stateForEvent('Whatever', {})).toBeNull();
  });
  it('treats only permission notifications as Needs you', () => {
    expect(stateForEvent('Notification', { notification_type: 'permission_prompt' })).toBe('waiting');
    expect(stateForEvent('Notification', { message: 'Claude needs your permission to use Bash' })).toBe('waiting');
    expect(stateForEvent('Notification', { notification_type: 'idle_prompt', message: 'Claude is waiting for your input' })).toBeNull();
  });
});

describe('describeTool', () => {
  it('shows the file name for file tools, on any OS', () => {
    expect(describeTool('Edit', { file_path: 'C:\\code\\pet\\src\\main.ts' })).toBe('main.ts');
    expect(describeTool('Read', { file_path: '/repo/README.md' })).toBe('README.md');
  });
  it('prefers the Bash description, else the first command line', () => {
    expect(describeTool('Bash', { command: 'npm test', description: 'Run tests' })).toBe('Run tests');
    expect(describeTool('Bash', { command: 'git status\ngit log' })).toBe('git status');
  });
  it('covers search, web and agents, and caps length at 60', () => {
    expect(describeTool('Grep', { pattern: 'TODO' })).toBe('TODO');
    expect(describeTool('WebFetch', { url: 'https://docs.anthropic.com/x' })).toBe('docs.anthropic.com');
    expect(describeTool('Agent', { description: 'Find callers' })).toBe('Find callers');
    expect(describeTool('Bash', { command: 'x'.repeat(100) })).toHaveLength(60);
    expect(describeTool('Unknown', {})).toBe('');
  });
});

describe('buildRequest', () => {
  it('names the tool and detail when known', () => {
    expect(buildRequest('Bash', 'git push', 'msg')).toBe('Allow Bash: git push?');
    expect(buildRequest('Write', '', 'msg')).toBe('Allow Write?');
    expect(buildRequest('', '', 'Claude needs your permission')).toBe('Claude needs your permission');
    expect(buildRequest('', '', undefined)).toBe('Claude needs your input');
  });
});

describe('nextRecord', () => {
  const base = (over: Partial<SessionRecord>): SessionRecord => ({
    version: 1, sessionId: 's1', state: 'ready', since: 0, workStart: 0, updated: 0, tool: '', detail: '', request: '',
    cwd: '/repo', project: 'pet', branch: 'main', transcriptPath: '/t.jsonl', pidChain: [10, 20], claudePid: 20, ...over,
  });

  it('starts a new task on a prompt after Ready or Done', () => {
    const r = nextRecord(base({ state: 'done', since: 50, workStart: 10 }), 's1', 'working', { hook_event_name: 'UserPromptSubmit' }, 100, ctx);
    expect(r).toMatchObject({ state: 'working', since: 100, workStart: 100, tool: '', detail: '' });
  });
  it('keeps the task start and state start while working', () => {
    const r = nextRecord(base({ state: 'working', since: 60, workStart: 40 }), 's1', 'working',
      { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: '/a/b.ts' } }, 100, ctx);
    expect(r).toMatchObject({ since: 60, workStart: 40, tool: 'Edit', detail: 'b.ts', updated: 100 });
  });
  it('keeps the task start through Needs you and into Done', () => {
    const w = nextRecord(base({ state: 'working', since: 60, workStart: 40, tool: 'Bash', detail: 'git push' }), 's1', 'waiting',
      { hook_event_name: 'Notification', notification_type: 'permission_prompt' }, 100, ctx);
    expect(w).toMatchObject({ state: 'waiting', since: 100, workStart: 40, request: 'Allow Bash: git push?' });
    const d = nextRecord(w, 's1', 'done', { hook_event_name: 'Stop' }, 200, ctx);
    expect(d).toMatchObject({ state: 'done', since: 200, workStart: 40, request: '' });
  });
  it('PostToolUse keeps the current tool', () => {
    const r = nextRecord(base({ state: 'working', since: 60, workStart: 40, tool: 'Edit', detail: 'b.ts' }), 's1', 'working', { hook_event_name: 'PostToolUse' }, 100, ctx);
    expect(r).toMatchObject({ tool: 'Edit', detail: 'b.ts' });
  });
  it('fills paths and context from the input on a fresh session', () => {
    const r = nextRecord(null, 's1', 'ready', { hook_event_name: 'SessionStart', cwd: '/repo', transcript_path: '/t.jsonl' }, 5, ctx);
    expect(r).toEqual({
      version: 1, sessionId: 's1', state: 'ready', since: 5, workStart: 5, updated: 5, tool: '', detail: '', request: '',
      cwd: '/repo', project: 'pet', branch: 'main', transcriptPath: '/t.jsonl', pidChain: [10, 20], claudePid: 20,
    });
  });
});

describe('isSessionRecord', () => {
  it('accepts a full record and rejects junk', () => {
    const r = nextRecord(null, 's1', 'ready', {}, 5, ctx);
    expect(isSessionRecord(r)).toBe(true);
    expect(isSessionRecord({ ...r, state: 'sleeping' })).toBe(false);
    expect(isSessionRecord({ ...r, since: '5' })).toBe(false);
    expect(isSessionRecord(null)).toBe(false);
  });
});
```

- [ ] **Step 3: Run to verify it fails**

Run: `npx vitest run tests/shared/session.test.ts`
Expected: FAIL, cannot resolve `../../src/shared/session`.

- [ ] **Step 4: Create `src/shared/session.ts`**

```ts
import type { HookInput, PetState, SessionContext, SessionRecord } from './types';

const STATES: PetState[] = ['ready', 'working', 'waiting', 'done'];
const MAX_DETAIL = 60;

export function stateForEvent(event: string, input: HookInput): PetState | 'end' | null {
  switch (event) {
    case 'SessionStart': return 'ready';
    case 'UserPromptSubmit':
    case 'PreToolUse':
    case 'PostToolUse': return 'working';
    case 'Notification':
      return input.notification_type === 'permission_prompt' || /permission/i.test(input.message ?? '') ? 'waiting' : null;
    case 'Stop': return 'done';
    case 'SessionEnd': return 'end';
    default: return null;
  }
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const baseName = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? '';
const cap = (s: string): string => (s.length > MAX_DETAIL ? s.slice(0, MAX_DETAIL - 1) + '…' : s);

export function describeTool(tool: string, input: Record<string, unknown> | undefined): string {
  const i = input ?? {};
  let d = '';
  switch (tool) {
    case 'Edit': case 'MultiEdit': case 'Write': case 'Read': case 'NotebookEdit':
      d = baseName(str(i.file_path) || str(i.notebook_path)); break;
    case 'Bash':
      d = str(i.description) || str(i.command).split('\n')[0]; break;
    case 'Grep': case 'Glob':
      d = str(i.pattern); break;
    case 'WebFetch':
      try { d = new URL(str(i.url)).host; } catch { d = ''; } break;
    case 'WebSearch':
      d = str(i.query); break;
    case 'Task': case 'Agent':
      d = str(i.description); break;
  }
  return cap(d.trim());
}

export function buildRequest(tool: string, detail: string, message: string | undefined): string {
  if (tool) return `Allow ${tool}${detail ? `: ${detail}` : ''}?`;
  return message?.trim() || 'Claude needs your input';
}

export function nextRecord(prev: SessionRecord | null, sessionId: string, state: PetState, input: HookInput, now: number, ctx: SessionContext): SessionRecord {
  const p = prev?.state;
  const busy = p === 'working' || p === 'waiting';
  let since = now;
  let workStart = now;
  if (state === 'working') {
    if (busy && prev) workStart = prev.workStart;
    if (p === 'working' && prev) since = prev.since;
  } else if (state === 'waiting' || state === 'done') {
    if (busy && prev) workStart = prev.workStart;
    if (p === state && prev) since = prev.since;
  }

  let tool = prev?.tool ?? '';
  let detail = prev?.detail ?? '';
  const event = input.hook_event_name;
  if (event === 'UserPromptSubmit' || state === 'ready') { tool = ''; detail = ''; }
  if (event === 'PreToolUse') { tool = str(input.tool_name); detail = describeTool(tool, input.tool_input); }

  return {
    version: 1,
    sessionId,
    state,
    since,
    workStart,
    updated: now,
    tool,
    detail,
    request: state === 'waiting' ? buildRequest(tool, detail, input.message) : '',
    cwd: input.cwd || prev?.cwd || '',
    project: ctx.project,
    branch: ctx.branch,
    transcriptPath: input.transcript_path || prev?.transcriptPath || '',
    pidChain: ctx.pidChain,
    claudePid: ctx.claudePid,
  };
}

export function isSessionRecord(x: unknown): x is SessionRecord {
  if (!x || typeof x !== 'object') return false;
  const r = x as Record<string, unknown>;
  const nums = ['since', 'workStart', 'updated'].every((k) => typeof r[k] === 'number');
  const strs = ['sessionId', 'tool', 'detail', 'request', 'cwd', 'project', 'branch', 'transcriptPath'].every((k) => typeof r[k] === 'string');
  return r.version === 1 && STATES.includes(r.state as PetState) && nums && strs
    && Array.isArray(r.pidChain) && (r.claudePid === null || typeof r.claudePid === 'number');
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run tests/shared/session.test.ts` then `npm run typecheck`
Expected: all PASS; `tsc` exits 0.

- [ ] **Step 6: Commit**

```bash
git add src/shared tests/shared
git commit -m "feat: add session types and state transitions"
```

---

### Task 3: Most urgent session and staleness

**Files:**
- Create: `src/shared/urgency.ts`, `tests/shared/urgency.test.ts`

**Interfaces:**
- Consumes: `SessionRecord`, `PetState` from `src/shared/types.ts`
- Produces:

```ts
export const DONE_FRESH_MS = 10 * 60_000;
export const STALE_MS = 24 * 60 * 60_000;
export type SeenMap = Record<string, number>; // sessionId -> ms when the user jumped to it
export function effectiveState(s: SessionRecord, now: number, seen: SeenMap): PetState;
export function isStale(s: SessionRecord, now: number, isAlive: (pid: number) => boolean): boolean;
export function pickMostUrgent(sessions: SessionRecord[], now: number, seen: SeenMap): SessionRecord | null;
```

- [ ] **Step 1: Write the failing test `tests/shared/urgency.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { DONE_FRESH_MS, STALE_MS, effectiveState, isStale, pickMostUrgent } from '../../src/shared/urgency';
import type { SessionRecord } from '../../src/shared/types';

const rec = (id: string, over: Partial<SessionRecord>): SessionRecord => ({
  version: 1, sessionId: id, state: 'ready', since: 0, workStart: 0, updated: 0, tool: '', detail: '', request: '',
  cwd: '', project: id, branch: '', transcriptPath: '', pidChain: [], claudePid: null, ...over,
});
const now = 1_000_000_000;

describe('effectiveState', () => {
  it('keeps a fresh, unseen Done', () => {
    expect(effectiveState(rec('a', { state: 'done', since: now - 1000 }), now, {})).toBe('done');
  });
  it('turns Done into Ready after 10 minutes', () => {
    expect(effectiveState(rec('a', { state: 'done', since: now - DONE_FRESH_MS - 1 }), now, {})).toBe('ready');
  });
  it('turns Done into Ready once the user jumped to it', () => {
    expect(effectiveState(rec('a', { state: 'done', since: now - 1000 }), now, { a: now - 500 })).toBe('ready');
    expect(effectiveState(rec('a', { state: 'done', since: now - 1000 }), now, { a: now - 2000 })).toBe('done');
  });
  it('leaves other states alone', () => {
    expect(effectiveState(rec('a', { state: 'waiting' }), now, { a: now })).toBe('waiting');
  });
});

describe('isStale', () => {
  it('drops sessions not updated for 24 hours', () => {
    expect(isStale(rec('a', { updated: now - STALE_MS - 1 }), now, () => true)).toBe(true);
    expect(isStale(rec('a', { updated: now - 1000 }), now, () => true)).toBe(false);
  });
  it('drops sessions whose Claude process is gone, but only if one was recorded', () => {
    expect(isStale(rec('a', { updated: now, claudePid: 42 }), now, () => false)).toBe(true);
    expect(isStale(rec('a', { updated: now, claudePid: null }), now, () => false)).toBe(false);
  });
});

describe('pickMostUrgent', () => {
  it('returns null for no sessions', () => {
    expect(pickMostUrgent([], now, {})).toBeNull();
  });
  it('orders Needs you > Done > Working > Ready', () => {
    const list = [
      rec('r', { state: 'ready', updated: now }),
      rec('w', { state: 'working', updated: now }),
      rec('d', { state: 'done', since: now - 1000, updated: now - 1000 }),
      rec('n', { state: 'waiting', updated: now - 5000 }),
    ];
    expect(pickMostUrgent(list, now, {})?.sessionId).toBe('n');
    expect(pickMostUrgent(list.slice(0, 3), now, {})?.sessionId).toBe('d');
    expect(pickMostUrgent(list.slice(0, 2), now, {})?.sessionId).toBe('w');
  });
  it('ranks a seen Done as Ready', () => {
    const list = [rec('w', { state: 'working', updated: now - 9000 }), rec('d', { state: 'done', since: now - 1000, updated: now })];
    expect(pickMostUrgent(list, now, { d: now })?.sessionId).toBe('w');
  });
  it('breaks ties by most recently updated', () => {
    const list = [rec('a', { state: 'working', updated: now - 10 }), rec('b', { state: 'working', updated: now })];
    expect(pickMostUrgent(list, now, {})?.sessionId).toBe('b');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/shared/urgency.test.ts`
Expected: FAIL, cannot resolve `../../src/shared/urgency`.

- [ ] **Step 3: Create `src/shared/urgency.ts`**

```ts
import type { PetState, SessionRecord } from './types';

export const DONE_FRESH_MS = 10 * 60_000;
export const STALE_MS = 24 * 60 * 60_000;
export type SeenMap = Record<string, number>;

const RANK: Record<PetState, number> = { waiting: 3, done: 2, working: 1, ready: 0 };

export function effectiveState(s: SessionRecord, now: number, seen: SeenMap): PetState {
  if (s.state !== 'done') return s.state;
  const seenAt = seen[s.sessionId] ?? 0;
  if (now - s.since > DONE_FRESH_MS || seenAt >= s.since) return 'ready';
  return 'done';
}

export function isStale(s: SessionRecord, now: number, isAlive: (pid: number) => boolean): boolean {
  if (now - s.updated > STALE_MS) return true;
  return s.claudePid !== null && !isAlive(s.claudePid);
}

export function pickMostUrgent(sessions: SessionRecord[], now: number, seen: SeenMap): SessionRecord | null {
  let best: SessionRecord | null = null;
  let bestRank = -1;
  for (const s of sessions) {
    const r = RANK[effectiveState(s, now, seen)];
    if (r > bestRank || (r === bestRank && best && s.updated > best.updated)) {
      best = s;
      bestRank = r;
    }
  }
  return best;
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/shared/urgency.test.ts` then `npm run typecheck`
Expected: all PASS; `tsc` exits 0.

- [ ] **Step 5: Mutation check**

Temporarily change `seenAt >= s.since` to `seenAt > s.since` and rerun. Expected: the "once the user jumped to it" test still passes (equal times are rare), so instead change `RANK.waiting` to `0`: the ordering test must FAIL. Revert and rerun: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/shared/urgency.ts tests/shared/urgency.test.ts
git commit -m "feat: pick the most urgent Claude session"
```

---

### Task 4: Status text and the pet view

**Files:**
- Create: `src/shared/status.ts`, `tests/shared/status.test.ts`

**Interfaces:**
- Consumes: `SessionRecord`, `PetState`, `PetView` from `src/shared/types.ts`
- Produces:

```ts
export const SPINNER_VERBS: string[];
export function formatDuration(ms: number): string;
export function actionText(tool: string, detail: string): string;
export function truncate(text: string, max: number): string;
export function stateLabel(state: PetState): string;
export function buildView(s: SessionRecord | null, effective: PetState, now: number, sessionCount: number, doneText: string | null): PetView;
export function sessionLabel(s: SessionRecord, effective: PetState): string;
```

`PetView.title` for Working is the spinner verb with no dots; the renderer animates the dots.

- [ ] **Step 1: Write the failing test `tests/shared/status.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { SPINNER_VERBS, actionText, buildView, formatDuration, sessionLabel, stateLabel, truncate } from '../../src/shared/status';
import type { SessionRecord } from '../../src/shared/types';

const rec = (over: Partial<SessionRecord>): SessionRecord => ({
  version: 1, sessionId: 's', state: 'ready', since: 0, workStart: 0, updated: 0, tool: '', detail: '', request: '',
  cwd: '', project: 'pet', branch: 'main', transcriptPath: '', pidChain: [], claudePid: null, ...over,
});

describe('formatDuration', () => {
  it('formats seconds, minutes and hours', () => {
    expect(formatDuration(-5)).toBe('0s');
    expect(formatDuration(42_000)).toBe('42s');
    expect(formatDuration(134_000)).toBe('2m 14s');
    expect(formatDuration(3_725_000)).toBe('1h 2m');
  });
});

describe('actionText', () => {
  it('describes the tool with its detail', () => {
    expect(actionText('Edit', 'main.ts')).toBe('Editing main.ts');
    expect(actionText('Read', 'a.md')).toBe('Reading a.md');
    expect(actionText('Bash', 'npm test')).toBe('Running npm test');
    expect(actionText('Grep', 'TODO')).toBe('Searching for TODO');
    expect(actionText('WebFetch', 'x.com')).toBe('Browsing x.com');
    expect(actionText('Agent', 'Find callers')).toBe('Subagent: Find callers');
  });
  it('falls back to a generic label', () => {
    expect(actionText('', '')).toBe('Thinking');
    expect(actionText('Edit', '')).toBe('Editing files');
    expect(actionText('mcp__x__y', '')).toBe('Using a tool');
    expect(actionText('Custom', '')).toBe('Custom');
  });
});

describe('truncate', () => {
  it('cuts with an ellipsis', () => {
    expect(truncate('hello', 10)).toBe('hello');
    expect(truncate('hello world', 6)).toBe('hello…');
  });
});

describe('buildView', () => {
  const now = 1_000_000;
  it('shows Ready when there is no session', () => {
    expect(buildView(null, 'ready', now, 0, null)).toEqual({ mood: 'ready', title: 'Ready', detail: 'Waiting for your prompt', full: 'Ready · Waiting for your prompt', since: 0, sessionCount: 0 });
  });
  it('shows a spinner verb, the action and the elapsed time while working', () => {
    const v = buildView(rec({ state: 'working', since: now - 1000, workStart: now - 134_000, tool: 'Edit', detail: 'main.ts' }), 'working', now, 2, null);
    expect(SPINNER_VERBS).toContain(v.title);
    expect(v.detail).toBe('Editing main.ts · 2m 14s');
    expect(v.mood).toBe('working');
    expect(v.since).toBe(now - 1000);
    expect(v.sessionCount).toBe(2);
    expect(v.full).toBe(`${v.title} · Editing main.ts · 2m 14s\npet · main`);
  });
  it('shows the request when Claude needs you', () => {
    const v = buildView(rec({ state: 'waiting', request: 'Allow Bash: git push?' }), 'waiting', now, 1, null);
    expect(v).toMatchObject({ mood: 'waiting', title: 'Needs you', detail: 'Allow Bash: git push?' });
  });
  it('shows the summary when done, else All finished', () => {
    expect(buildView(rec({ state: 'done' }), 'done', now, 1, 'Fixed login bug').detail).toBe('Fixed login bug');
    expect(buildView(rec({ state: 'done' }), 'done', now, 1, null).detail).toBe('All finished');
  });
  it('shows an expired Done as Ready', () => {
    expect(buildView(rec({ state: 'done' }), 'ready', now, 1, 'x')).toMatchObject({ mood: 'ready', title: 'Ready' });
  });
});

describe('labels', () => {
  it('names states and sessions for the menu', () => {
    expect(stateLabel('waiting')).toBe('Needs you');
    expect(sessionLabel(rec({}), 'working')).toBe('pet · main · Working');
    expect(sessionLabel(rec({ project: '', branch: '' }), 'done')).toBe('Session · Done');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/shared/status.test.ts`
Expected: FAIL, cannot resolve `../../src/shared/status`.

- [ ] **Step 3: Create `src/shared/status.ts`**

```ts
import type { PetState, PetView, SessionRecord } from './types';

export const SPINNER_VERBS = [
  'Forging', 'Herding', 'Stewing', 'Brewing', 'Ideating', 'Crafting', 'Honking',
  'Hustling', 'Whirring', 'Thinking', 'Clauding', 'Doodling', 'Noodling', 'Hatching',
  'Finagling', 'Churning', 'Shucking', 'Puttering', 'Tinkering', 'Moseying', 'Conjuring',
  'Mustering', 'Wrangling', 'Pondering', 'Crunching', 'Cogitating', 'Marinating', 'Simmering',
];

export function formatDuration(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

const VERB: Record<string, [string, string]> = {
  Edit: ['Editing', 'Editing files'], MultiEdit: ['Editing', 'Editing files'], Write: ['Editing', 'Editing files'],
  NotebookEdit: ['Editing', 'Editing files'], Read: ['Reading', 'Reading files'],
  Bash: ['Running', 'Running a command'], Grep: ['Searching for', 'Searching the code'], Glob: ['Searching for', 'Searching the code'],
  WebFetch: ['Browsing', 'Browsing the web'], WebSearch: ['Searching the web for', 'Browsing the web'],
  Task: ['Subagent:', 'Running a subagent'], Agent: ['Subagent:', 'Running a subagent'], TodoWrite: ['Planning', 'Planning'],
};

export function actionText(tool: string, detail: string): string {
  if (!tool) return 'Thinking';
  const v = VERB[tool];
  if (v) return detail ? `${v[0]} ${detail}` : v[1];
  return tool.startsWith('mcp__') ? 'Using a tool' : tool;
}

export function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, Math.max(0, max - 1)) + '…' : text;
}

export function stateLabel(state: PetState): string {
  return { ready: 'Ready', working: 'Working', waiting: 'Needs you', done: 'Done' }[state];
}

function spinnerVerb(s: SessionRecord, now: number): string {
  const n = SPINNER_VERBS.length;
  const seed = Math.floor(s.workStart / 1000) % n;
  const step = Math.floor(Math.max(0, now - s.since) / 3200);
  return SPINNER_VERBS[(seed + step * 11) % n];
}

export function buildView(s: SessionRecord | null, effective: PetState, now: number, sessionCount: number, doneText: string | null): PetView {
  let title = 'Ready';
  let detail = 'Waiting for your prompt';
  if (s && effective === 'working') {
    title = spinnerVerb(s, now);
    detail = `${actionText(s.tool, s.detail)} · ${formatDuration(now - s.workStart)}`;
  } else if (s && effective === 'waiting') {
    title = 'Needs you';
    detail = s.request || 'Claude needs your input';
  } else if (s && effective === 'done') {
    title = 'Done';
    detail = doneText || 'All finished';
  }
  const where = s ? [s.project, s.branch].filter(Boolean).join(' · ') : '';
  const full = [`${title} · ${detail}`, where].filter(Boolean).join('\n');
  return { mood: effective, title, detail, full, since: s ? s.since : 0, sessionCount };
}

export function sessionLabel(s: SessionRecord, effective: PetState): string {
  return [s.project || 'Session', s.branch, stateLabel(effective)].filter(Boolean).join(' · ');
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/shared/status.test.ts` then `npm run typecheck`
Expected: all PASS; `tsc` exits 0.

- [ ] **Step 5: Commit**

```bash
git add src/shared/status.ts tests/shared/status.test.ts
git commit -m "feat: build the pet status text"
```

---

### Task 5: Claude Code hook

**Files:**
- Create: `src/hook/process.ts`, `src/hook/git.ts`, `src/hook/store.ts`, `src/hook/launch.ts`, `src/hook/run.ts`, `src/hook/index.ts`
- Test: `tests/hook/process.test.ts`, `tests/hook/git.test.ts`, `tests/hook/run.test.ts`

**Interfaces:**
- Consumes: `stateForEvent`, `nextRecord`, `isSessionRecord` (Task 2); `sessionsDir`, `pidFile`, `launchFile` (Task 1); `SessionRecord`, `HookInput`, `SessionContext` (Task 2)
- Produces:

```ts
// src/hook/process.ts
export interface ProcInfo { pid: number; ppid: number; name: string }
export function parseProcessTable(text: string): ProcInfo[];
export function walkChain(start: number, procs: ProcInfo[], max?: number): ProcInfo[];
export function pickClaudePid(chain: ProcInfo[]): number | null;
export function readProcessTable(platform: NodeJS.Platform): ProcInfo[];
// src/hook/git.ts
export function parseGitOutput(cwd: string, out: string): { project: string; branch: string };
export function gitInfo(cwd: string): { project: string; branch: string };
// src/hook/store.ts
export function safeId(id: string): string;
export function readRecord(dir: string, id: string): SessionRecord | null;
export function writeRecord(dir: string, rec: SessionRecord): void;
export function deleteRecord(dir: string, id: string): void;
// src/hook/launch.ts
export function maybeLaunchPet(home: string): void;
// src/hook/run.ts
export interface HookDeps {
  home: string; now: number; env: Record<string, string | undefined>; startPid: number; platform: NodeJS.Platform;
  readProcs: (platform: NodeJS.Platform) => ProcInfo[];
  gitInfo: (cwd: string) => { project: string; branch: string };
  launch: (home: string) => void;
}
export function runHook(raw: string, deps: HookDeps): void;
```

- [ ] **Step 1: Write the failing tests**

`tests/hook/process.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { parseProcessTable, pickClaudePid, walkChain } from '../../src/hook/process';

describe('process table', () => {
  const text = [
    '  100   1 explorer.exe',
    '  200 100 WindowsTerminal.exe',
    '  300 200 pwsh.exe',
    '  400 300 claude.exe',
    '  500 400 bash.exe',
    '  600 500 /usr/local/bin/node',
    'garbage line',
  ].join('\n');

  it('parses pid, parent pid and base name', () => {
    const p = parseProcessTable(text);
    expect(p).toHaveLength(6);
    expect(p[5]).toEqual({ pid: 600, ppid: 500, name: 'node' });
  });
  it('walks up from a pid and stops at unknown or repeated parents', () => {
    const chain = walkChain(500, parseProcessTable(text));
    expect(chain.map((c) => c.pid)).toEqual([500, 400, 300, 200, 100]);
    expect(walkChain(999, parseProcessTable(text))).toEqual([]);
    expect(walkChain(1, [{ pid: 1, ppid: 1, name: 'x' }]).map((c) => c.pid)).toEqual([1]);
  });
  it('picks the claude process, else node, else null', () => {
    const p = parseProcessTable(text);
    expect(pickClaudePid(walkChain(500, p))).toBe(400);
    expect(pickClaudePid([{ pid: 7, ppid: 1, name: 'node.exe' }])).toBe(7);
    expect(pickClaudePid([{ pid: 7, ppid: 1, name: 'bash' }])).toBeNull();
  });
});
```

`tests/hook/git.test.ts`:

```ts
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
```

`tests/hook/run.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runHook, type HookDeps } from '../../src/hook/run';
import { sessionsDir } from '../../src/shared/paths';

let home: string;
let deps: HookDeps;
const file = (id = 's1') => join(sessionsDir(home), `${id}.json`);
const read = (id = 's1') => JSON.parse(readFileSync(file(id), 'utf8'));
const ev = (o: object) => JSON.stringify({ session_id: 's1', cwd: '/repo', transcript_path: '/t.jsonl', ...o });

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'pet-hook-'));
  deps = {
    home, now: 1000, env: {}, startPid: 500, platform: 'win32',
    readProcs: vi.fn(() => [{ pid: 500, ppid: 400, name: 'bash.exe' }, { pid: 400, ppid: 300, name: 'claude.exe' }, { pid: 300, ppid: 1, name: 'pwsh.exe' }]),
    gitInfo: vi.fn(() => ({ project: 'pet', branch: 'main' })),
    launch: vi.fn(),
  };
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe('runHook', () => {
  it('records Ready on SessionStart and launches the pet', () => {
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    expect(read()).toMatchObject({ state: 'ready', project: 'pet', branch: 'main', pidChain: [500, 400, 300], claudePid: 400, transcriptPath: '/t.jsonl' });
    expect(deps.launch).toHaveBeenCalledWith(home);
  });
  it('records the tool on PreToolUse', () => {
    runHook(ev({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: '/repo/a.ts' } }), deps);
    expect(read()).toMatchObject({ state: 'working', tool: 'Edit', detail: 'a.ts' });
  });
  it('records Needs you for a permission prompt and ignores idle prompts', () => {
    runHook(ev({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git push' } }), deps);
    runHook(ev({ hook_event_name: 'Notification', notification_type: 'permission_prompt' }), { ...deps, now: 2000 });
    expect(read()).toMatchObject({ state: 'waiting', request: 'Allow Bash: git push?' });
    runHook(ev({ hook_event_name: 'Notification', notification_type: 'idle_prompt' }), { ...deps, now: 3000 });
    expect(read()).toMatchObject({ state: 'waiting', updated: 2000 });
  });
  it('reads the process table only once per session', () => {
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    runHook(ev({ hook_event_name: 'UserPromptSubmit' }), deps);
    runHook(ev({ hook_event_name: 'Stop' }), deps);
    expect(deps.readProcs).toHaveBeenCalledTimes(1);
    expect(read()).toMatchObject({ state: 'done', pidChain: [500, 400, 300] });
  });
  it('deletes the session file on SessionEnd', () => {
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    runHook(ev({ hook_event_name: 'SessionEnd' }), deps);
    expect(existsSync(file())).toBe(false);
  });
  it('does nothing for the pet\'s own summary calls', () => {
    runHook(ev({ hook_event_name: 'SessionStart' }), { ...deps, env: { CLAUDE_PET_INTERNAL: '1' } });
    expect(existsSync(file())).toBe(false);
    expect(deps.launch).not.toHaveBeenCalled();
  });
  it('sanitises the session id and survives bad input', () => {
    runHook(JSON.stringify({ hook_event_name: 'SessionStart', session_id: '../../evil' }), deps);
    expect(existsSync(file('evil'))).toBe(true);
    expect(() => runHook('not json', deps)).not.toThrow();
    expect(() => runHook('{}', deps)).not.toThrow();
  });
  it('keeps working when the process table or git fails', () => {
    deps.readProcs = vi.fn(() => { throw new Error('boom'); });
    deps.gitInfo = vi.fn(() => { throw new Error('boom'); });
    runHook(ev({ hook_event_name: 'SessionStart' }), deps);
    expect(read()).toMatchObject({ state: 'ready', pidChain: [], claudePid: null, project: 'repo', branch: '' });
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/hook`
Expected: FAIL, cannot resolve `../../src/hook/process`, `../../src/hook/git`, `../../src/hook/run`.

- [ ] **Step 3: Create `src/hook/process.ts`**

```ts
import { execFileSync } from 'node:child_process';

export interface ProcInfo { pid: number; ppid: number; name: string }

export function parseProcessTable(text: string): ProcInfo[] {
  const out: ProcInfo[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/);
    if (!m) continue;
    const name = m[3].trim().split(/[\\/]/).pop() ?? '';
    out.push({ pid: Number(m[1]), ppid: Number(m[2]), name });
  }
  return out;
}

export function walkChain(start: number, procs: ProcInfo[], max = 20): ProcInfo[] {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const chain: ProcInfo[] = [];
  const seen = new Set<number>();
  let cur = byPid.get(start);
  while (cur && !seen.has(cur.pid) && chain.length < max) {
    chain.push(cur);
    seen.add(cur.pid);
    cur = byPid.get(cur.ppid);
  }
  return chain;
}

export function pickClaudePid(chain: ProcInfo[]): number | null {
  const claude = chain.find((p) => /^claude(\.exe)?$/i.test(p.name));
  if (claude) return claude.pid;
  const node = chain.find((p) => /^node(\.exe)?$/i.test(p.name));
  return node ? node.pid : null;
}

export function readProcessTable(platform: NodeJS.Platform): ProcInfo[] {
  if (platform === 'win32') {
    const out = execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      "Get-CimInstance Win32_Process | ForEach-Object { '{0} {1} {2}' -f $_.ProcessId,$_.ParentProcessId,$_.Name }",
    ], { encoding: 'utf8', timeout: 4000, windowsHide: true });
    return parseProcessTable(out);
  }
  return parseProcessTable(execFileSync('ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8', timeout: 2000 }));
}
```

- [ ] **Step 4: Create `src/hook/git.ts`**

```ts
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
```

- [ ] **Step 5: Create `src/hook/store.ts`**

```ts
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isSessionRecord } from '../shared/session';
import type { SessionRecord } from '../shared/types';

export function safeId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '') || 'default';
}

export function readRecord(dir: string, id: string): SessionRecord | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(dir, `${safeId(id)}.json`), 'utf8'));
    return isSessionRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeRecord(dir: string, rec: SessionRecord): void {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${safeId(rec.sessionId)}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(rec));
  renameSync(tmp, file);
}

export function deleteRecord(dir: string, id: string): void {
  rmSync(join(dir, `${safeId(id)}.json`), { force: true });
}
```

- [ ] **Step 6: Create `src/hook/launch.ts`**

```ts
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { launchFile, pidFile } from '../shared/paths';

function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

export function maybeLaunchPet(home: string): void {
  try {
    const pid = Number(readFileSync(pidFile(home), 'utf8').trim());
    if (pid > 0 && alive(pid)) return;
  } catch { /* no pid file: not running */ }
  try {
    const app = JSON.parse(readFileSync(launchFile(home), 'utf8')) as { command?: unknown; args?: unknown };
    if (typeof app.command !== 'string' || !Array.isArray(app.args)) return;
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(app.command, app.args.map(String), { detached: true, stdio: 'ignore', windowsHide: false, env });
    child.unref();
  } catch { /* setup not run: nothing to launch */ }
}
```

- [ ] **Step 7: Create `src/hook/run.ts`**

```ts
import { sessionsDir } from '../shared/paths';
import { nextRecord, stateForEvent } from '../shared/session';
import type { HookInput, SessionContext } from '../shared/types';
import { pickClaudePid, walkChain, type ProcInfo } from './process';
import { deleteRecord, readRecord, safeId, writeRecord } from './store';

export interface HookDeps {
  home: string;
  now: number;
  env: Record<string, string | undefined>;
  startPid: number;
  platform: NodeJS.Platform;
  readProcs: (platform: NodeJS.Platform) => ProcInfo[];
  gitInfo: (cwd: string) => { project: string; branch: string };
  launch: (home: string) => void;
}

const baseName = (p: string): string => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? '';

export function runHook(raw: string, deps: HookDeps): void {
  if (deps.env.CLAUDE_PET_INTERNAL === '1') return;
  let input: HookInput;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    input = parsed as HookInput;
  } catch {
    return;
  }
  const event = String(input.hook_event_name ?? '');
  const state = stateForEvent(event, input);
  if (!state) return;
  const id = safeId(String(input.session_id ?? ''));
  const dir = sessionsDir(deps.home);

  if (state === 'end') { deleteRecord(dir, id); return; }

  const prev = readRecord(dir, id);
  let pidChain = prev?.pidChain ?? [];
  let claudePid = prev?.claudePid ?? null;
  if (!prev) {
    try {
      const chain = walkChain(deps.startPid, deps.readProcs(deps.platform));
      pidChain = chain.map((p) => p.pid);
      claudePid = pickClaudePid(chain);
    } catch { pidChain = []; claudePid = null; }
  }

  const cwd = input.cwd || prev?.cwd || '';
  let project = prev?.project ?? baseName(cwd);
  let branch = prev?.branch ?? '';
  if (!prev || event === 'SessionStart' || event === 'UserPromptSubmit') {
    try { ({ project, branch } = deps.gitInfo(cwd)); } catch { project = baseName(cwd); branch = ''; }
  }

  const ctx: SessionContext = { project, branch, pidChain, claudePid };
  writeRecord(dir, nextRecord(prev, id, state, input, deps.now, ctx));
  if (event === 'SessionStart') deps.launch(deps.home);
}
```

- [ ] **Step 8: Create `src/hook/index.ts`**

```ts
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
```

- [ ] **Step 9: Run the tests**

Run: `npx vitest run tests/hook` then `npm run typecheck`
Expected: all PASS; `tsc` exits 0.

- [ ] **Step 10: Check the built hook stays silent** (PowerShell, using a throwaway home)

```powershell
npm run build
$env:USERPROFILE_BAK = $env:USERPROFILE; $env:USERPROFILE = "$env:TEMP\pet-hook-check"; $env:HOME = $env:USERPROFILE
'{"hook_event_name":"UserPromptSubmit","session_id":"check","cwd":"C:/"}' | node dist/hook.js; "exit=$LASTEXITCODE"
Get-Content "$env:USERPROFILE\.claude\claude-pet\sessions\check.json"
$env:USERPROFILE = $env:USERPROFILE_BAK; Remove-Item Env:HOME
```

Expected: the only output lines are `exit=0` and the JSON record with `"state":"working"`. No other stdout.

- [ ] **Step 11: Commit**

```bash
git add src/hook tests/hook
git commit -m "feat: add the Claude Code hook that records session state"
```

---

### Task 6: Setup and uninstall

**Files:**
- Create: `src/setup/settings.ts`, `src/setup/index.ts`, `tests/setup/settings.test.ts`

**Interfaces:**
- Consumes: `petDir`, `hookFile`, `launchFile` (Task 1); built `dist/hook.js` (Task 5)
- Produces:

```ts
export const HOOK_MARK: string; // 'claude-pet/hook.js' built from petDir, used to find the pet's own entries
export const HOOK_EVENTS: { event: string; matcher?: string }[];
export function hookCommand(hookPath: string): string;
export function addPetHooks(settings: Record<string, unknown>, hookPath: string): Record<string, unknown>;
export function removePetHooks(settings: Record<string, unknown>): Record<string, unknown>;
```

- [ ] **Step 1: Write the failing test `tests/setup/settings.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { HOOK_EVENTS, addPetHooks, hookCommand, removePetHooks } from '../../src/setup/settings';

const hookPath = 'C:\\Users\\me\\.claude\\claude-pet\\hook.js';
const other = { hooks: [{ type: 'command', command: 'my-other-hook' }] };

describe('settings merge', () => {
  it('quotes the hook path with forward slashes', () => {
    expect(hookCommand(hookPath)).toBe('node "C:/Users/me/.claude/claude-pet/hook.js"');
  });
  it('adds one entry per event, with matchers, keeping other hooks and settings', () => {
    const s = addPetHooks({ model: 'opus', hooks: { Stop: [other] } }, hookPath) as any;
    expect(s.model).toBe('opus');
    for (const { event, matcher } of HOOK_EVENTS) {
      const groups = s.hooks[event];
      const pet = groups.filter((g: any) => g.hooks[0].command.includes('claude-pet/hook.js'));
      expect(pet).toHaveLength(1);
      expect(pet[0].matcher).toBe(matcher);
      expect(pet[0].hooks[0]).toEqual({ type: 'command', command: hookCommand(hookPath), timeout: 5 });
    }
    expect(s.hooks.Stop[0]).toEqual(other);
  });
  it('does not duplicate entries when run again', () => {
    const once = addPetHooks({}, hookPath);
    expect(addPetHooks(once, hookPath)).toEqual(once);
  });
  it('removes only its own entries and drops empty events', () => {
    const s = removePetHooks(addPetHooks({ hooks: { Stop: [other] } }, hookPath)) as any;
    expect(s.hooks).toEqual({ Stop: [other] });
    expect(removePetHooks(addPetHooks({}, hookPath))).toEqual({});
  });
  it('does not mutate its input', () => {
    const input = { hooks: { Stop: [other] } };
    const copy = JSON.parse(JSON.stringify(input));
    addPetHooks(input, hookPath);
    expect(input).toEqual(copy);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/setup`
Expected: FAIL, cannot resolve `../../src/setup/settings`.

- [ ] **Step 3: Create `src/setup/settings.ts`**

```ts
import { hookFile } from '../shared/paths';

/** Marks the pet's own hook entries: the last two path parts of the installed hook. */
export const HOOK_MARK = hookFile('/').replace(/\\/g, '/').split('/').slice(-2).join('/');

export const HOOK_EVENTS: { event: string; matcher?: string }[] = [
  { event: 'SessionStart' },
  { event: 'UserPromptSubmit' },
  { event: 'PreToolUse', matcher: '*' },
  { event: 'PostToolUse', matcher: '*' },
  { event: 'Notification', matcher: 'permission_prompt' },
  { event: 'Stop' },
  { event: 'SessionEnd' },
];

type Group = { matcher?: string; hooks?: { command?: string }[] };

export function hookCommand(hookPath: string): string {
  return `node "${hookPath.replace(/\\/g, '/')}"`;
}

const isPet = (g: Group): boolean => (g.hooks ?? []).some((h) => (h.command ?? '').includes(HOOK_MARK));

export function removePetHooks(settings: Record<string, unknown>): Record<string, unknown> {
  const s = JSON.parse(JSON.stringify(settings)) as Record<string, unknown>;
  const hooks = (s.hooks ?? {}) as Record<string, Group[]>;
  for (const ev of Object.keys(hooks)) {
    hooks[ev] = (hooks[ev] ?? []).filter((g) => !isPet(g));
    if (hooks[ev].length === 0) delete hooks[ev];
  }
  if (Object.keys(hooks).length === 0) delete s.hooks; else s.hooks = hooks;
  return s;
}

export function addPetHooks(settings: Record<string, unknown>, hookPath: string): Record<string, unknown> {
  const s = removePetHooks(settings);
  const hooks = (s.hooks ?? {}) as Record<string, Group[]>;
  for (const { event, matcher } of HOOK_EVENTS) {
    const group: Record<string, unknown> = { hooks: [{ type: 'command', command: hookCommand(hookPath), timeout: 5 }] };
    hooks[event] = [...(hooks[event] ?? []), matcher ? { matcher, ...group } : group];
  }
  s.hooks = hooks;
  return s;
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/setup`
Expected: all PASS.

- [ ] **Step 5: Create `src/setup/index.ts`**

```ts
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { hookFile, launchFile, petDir } from '../shared/paths';
import { addPetHooks, removePetHooks } from './settings';

const home = homedir();
const settingsPath = join(home, '.claude', 'settings.json');
const repoRoot = resolve(__dirname, '..');

function readSettings(): Record<string, unknown> {
  if (!existsSync(settingsPath)) return {};
  return JSON.parse(readFileSync(settingsPath, 'utf8')) as Record<string, unknown>;
}

function writeSettings(next: Record<string, unknown>): void {
  mkdirSync(join(home, '.claude'), { recursive: true });
  if (existsSync(settingsPath)) {
    const backup = `${settingsPath}.claude-pet-backup-${Date.now()}`;
    copyFileSync(settingsPath, backup);
    console.log(`Backed up settings to ${backup}`);
  }
  writeFileSync(settingsPath, JSON.stringify(next, null, 2) + '\n');
}

function install(): void {
  mkdirSync(petDir(home), { recursive: true });
  copyFileSync(join(repoRoot, 'dist', 'hook.js'), hookFile(home));
  // In plain Node, require('electron') returns the path to the Electron binary.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const electronPath = require('electron') as unknown as string;
  writeFileSync(launchFile(home), JSON.stringify({ command: electronPath, args: [repoRoot] }, null, 2));
  writeSettings(addPetHooks(readSettings(), hookFile(home)));
  console.log('Claude Pet is installed. It opens the next time you start Claude Code.');
  console.log('To open it now: npm start');
}

function uninstall(): void {
  writeSettings(removePetHooks(readSettings()));
  rmSync(petDir(home), { recursive: true, force: true });
  console.log('Claude Pet hooks and files are removed. Quit the pet from its menu if it is still open.');
}

try {
  if (process.argv.includes('--uninstall')) uninstall(); else install();
} catch (e) {
  console.error(`Setup failed: ${(e as Error).message}`);
  process.exit(1);
}
```

- [ ] **Step 6: Type check and build**

Run: `npm run typecheck` then `npm run build`
Expected: `tsc` exits 0; `dist/setup.js` and `dist/hook.js` exist.

- [ ] **Step 7: Commit**

```bash
git add src/setup tests/setup
git commit -m "feat: add setup that installs the hook into Claude Code settings"
```

---

### Task 7: Session watcher in the main process

**Files:**
- Create: `src/main/sessions.ts`, `tests/main/sessions.test.ts`

**Interfaces:**
- Consumes: `isSessionRecord` (Task 2), `SessionRecord` (Task 2)
- Produces:

```ts
export function loadSessions(dir: string): SessionRecord[];
export class SessionWatcher {
  constructor(dir: string, onChange: (sessions: SessionRecord[]) => void, pollMs?: number);
  start(): void;
  stop(): void;
}
```

`SessionWatcher` calls `onChange` once on `start()`, then whenever the folder's contents change (fs.watch, debounced 100 ms, plus a poll every `pollMs`, default 2000, because fs.watch can miss events). It only calls `onChange` when the loaded list differs from the last one.

- [ ] **Step 1: Write the failing test `tests/main/sessions.test.ts`**

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SessionWatcher, loadSessions } from '../../src/main/sessions';
import type { SessionRecord } from '../../src/shared/types';

let dir: string;
const rec = (id: string): SessionRecord => ({
  version: 1, sessionId: id, state: 'working', since: 1, workStart: 1, updated: 1, tool: '', detail: '', request: '',
  cwd: '', project: 'p', branch: '', transcriptPath: '', pidChain: [], claudePid: null,
});

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pet-sessions-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('loadSessions', () => {
  it('loads valid records and skips junk', () => {
    writeFileSync(join(dir, 'a.json'), JSON.stringify(rec('a')));
    writeFileSync(join(dir, 'b.json'), '{broken');
    writeFileSync(join(dir, 'c.json'), JSON.stringify({ version: 2 }));
    writeFileSync(join(dir, 'd.json.123.tmp'), JSON.stringify(rec('d')));
    expect(loadSessions(dir).map((s) => s.sessionId)).toEqual(['a']);
  });
  it('returns nothing for a missing folder', () => {
    expect(loadSessions(join(dir, 'nope'))).toEqual([]);
  });
});

describe('SessionWatcher', () => {
  it('reports the initial list and later changes', async () => {
    const calls: string[][] = [];
    const w = new SessionWatcher(dir, (list) => calls.push(list.map((s) => s.sessionId)), 200);
    w.start();
    expect(calls).toEqual([[]]);
    writeFileSync(join(dir, 'a.json'), JSON.stringify(rec('a')));
    await new Promise((r) => setTimeout(r, 600));
    w.stop();
    expect(calls.at(-1)).toEqual(['a']);
    expect(calls).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/main/sessions.test.ts`
Expected: FAIL, cannot resolve `../../src/main/sessions`.

- [ ] **Step 3: Create `src/main/sessions.ts`**

```ts
import { mkdirSync, readFileSync, readdirSync, watch, type FSWatcher } from 'node:fs';
import { join } from 'node:path';
import { isSessionRecord } from '../shared/session';
import type { SessionRecord } from '../shared/types';

export function loadSessions(dir: string): SessionRecord[] {
  let names: string[];
  try { names = readdirSync(dir); } catch { return []; }
  const out: SessionRecord[] = [];
  for (const name of names.filter((n) => n.endsWith('.json')).sort()) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      if (isSessionRecord(parsed)) out.push(parsed);
    } catch { /* partially written or invalid: skip */ }
  }
  return out;
}

export class SessionWatcher {
  private watcher: FSWatcher | null = null;
  private timer: NodeJS.Timeout | null = null;
  private debounce: NodeJS.Timeout | null = null;
  private last = '';

  constructor(private dir: string, private onChange: (sessions: SessionRecord[]) => void, private pollMs = 2000) {}

  start(): void {
    mkdirSync(this.dir, { recursive: true });
    this.check(true);
    try {
      this.watcher = watch(this.dir, () => {
        if (this.debounce) clearTimeout(this.debounce);
        this.debounce = setTimeout(() => this.check(false), 100);
      });
    } catch { this.watcher = null; }
    this.timer = setInterval(() => this.check(false), this.pollMs);
  }

  stop(): void {
    this.watcher?.close();
    if (this.timer) clearInterval(this.timer);
    if (this.debounce) clearTimeout(this.debounce);
    this.watcher = null;
    this.timer = null;
  }

  private check(force: boolean): void {
    const list = loadSessions(this.dir);
    const sig = JSON.stringify(list);
    if (!force && sig === this.last) return;
    this.last = sig;
    this.onChange(list);
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/main/sessions.test.ts` then `npm run typecheck`
Expected: all PASS; `tsc` exits 0.

- [ ] **Step 5: Commit**

```bash
git add src/main/sessions.ts tests/main/sessions.test.ts
git commit -m "feat: watch the session folder in the pet"
```

---

### Task 8: Pet settings and window placement

**Files:**
- Create: `src/main/settings.ts`, `tests/main/settings.test.ts`

**Interfaces:**
- Consumes: nothing beyond Node
- Produces:

```ts
export interface PetSettings { x: number | null; y: number | null; summaries: boolean }
export const DEFAULT_SETTINGS: PetSettings;
export function loadSettings(file: string): PetSettings;
export function saveSettings(file: string, s: PetSettings): void;
export interface Rect { x: number; y: number; width: number; height: number }
export const WINDOW_SIZE: { width: number; height: number }; // 560 x 170
export const PET_RECT: Rect; // mascot area inside the window: { x: 0, y: 110, width: 130, height: 60 }
export function defaultPosition(primary: Rect): { x: number; y: number };
export function placeWindow(saved: { x: number; y: number } | null, workAreas: Rect[], primary: Rect): { x: number; y: number };
```

- [ ] **Step 1: Write the failing test `tests/main/settings.test.ts`**

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, WINDOW_SIZE, defaultPosition, loadSettings, placeWindow, saveSettings } from '../../src/main/settings';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pet-settings-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const primary = { x: 0, y: 0, width: 1920, height: 1040 };

describe('settings file', () => {
  it('returns defaults for a missing or broken file', () => {
    expect(loadSettings(join(dir, 'none.json'))).toEqual(DEFAULT_SETTINGS);
    writeFileSync(join(dir, 'bad.json'), '{oops');
    expect(loadSettings(join(dir, 'bad.json'))).toEqual(DEFAULT_SETTINGS);
  });
  it('round-trips and ignores wrong types', () => {
    const f = join(dir, 's.json');
    saveSettings(f, { x: 10, y: 20, summaries: false });
    expect(loadSettings(f)).toEqual({ x: 10, y: 20, summaries: false });
    writeFileSync(f, JSON.stringify({ x: 'a', y: 5, summaries: 'yes' }));
    expect(loadSettings(f)).toEqual({ x: null, y: 5, summaries: true });
  });
});

describe('placement', () => {
  it('defaults to the bottom-right of the primary screen', () => {
    expect(defaultPosition(primary)).toEqual({ x: 1920 - WINDOW_SIZE.width - 16, y: 1040 - WINDOW_SIZE.height - 16 });
  });
  it('keeps a saved position whose mascot is on a screen', () => {
    expect(placeWindow({ x: 100, y: 100 }, [primary], primary)).toEqual({ x: 100, y: 100 });
  });
  it('accepts a position on a second monitor', () => {
    const second = { x: 1920, y: 0, width: 1920, height: 1080 };
    expect(placeWindow({ x: 2500, y: 300 }, [primary, second], primary)).toEqual({ x: 2500, y: 300 });
  });
  it('falls back to the default when the saved monitor is gone', () => {
    expect(placeWindow({ x: 2500, y: 300 }, [primary], primary)).toEqual(defaultPosition(primary));
    expect(placeWindow(null, [primary], primary)).toEqual(defaultPosition(primary));
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/main/settings.test.ts`
Expected: FAIL, cannot resolve `../../src/main/settings`.

- [ ] **Step 3: Create `src/main/settings.ts`**

```ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface PetSettings { x: number | null; y: number | null; summaries: boolean }
export const DEFAULT_SETTINGS: PetSettings = { x: null, y: null, summaries: true };

export interface Rect { x: number; y: number; width: number; height: number }
export const WINDOW_SIZE = { width: 560, height: 170 };
export const PET_RECT: Rect = { x: 0, y: 110, width: 130, height: 60 };

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function loadSettings(file: string): PetSettings {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    return { x: num(raw.x), y: num(raw.y), summaries: typeof raw.summaries === 'boolean' ? raw.summaries : DEFAULT_SETTINGS.summaries };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(file: string, s: PetSettings): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(s, null, 2));
}

export function defaultPosition(primary: Rect): { x: number; y: number } {
  return { x: primary.x + primary.width - WINDOW_SIZE.width - 16, y: primary.y + primary.height - WINDOW_SIZE.height - 16 };
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

export function placeWindow(saved: { x: number; y: number } | null, workAreas: Rect[], primary: Rect): { x: number; y: number } {
  if (saved) {
    const pet: Rect = { x: saved.x + PET_RECT.x, y: saved.y + PET_RECT.y, width: PET_RECT.width, height: PET_RECT.height };
    if (workAreas.some((a) => overlaps(pet, a))) return saved;
  }
  return defaultPosition(primary);
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/main/settings.test.ts` then `npm run typecheck`
Expected: all PASS; `tsc` exits 0.

- [ ] **Step 5: Commit**

```bash
git add src/main/settings.ts tests/main/settings.test.ts
git commit -m "feat: save the pet position and settings"
```

---

### Task 9: Pet window renderer

**Files:**
- Create: `src/renderer/mascot.js` (copied from `docs/spine/plans/assets/mascot.js`), `src/renderer/mascot.d.ts`, `src/renderer/layout.ts`, `src/renderer/index.html`, `src/renderer/index.ts`, `src/main/preload.ts`, `src/renderer/global.d.ts`
- Test: `tests/renderer/layout.test.ts`

**Interfaces:**
- Consumes: `PetView`, `PetState` (Task 2); `WINDOW_SIZE`, `PET_RECT` values (Task 8, duplicated as constants in the renderer because the renderer bundle must not import Node modules)
- Produces:

```ts
// window.pet, exposed by src/main/preload.ts
interface PetApi {
  onView(cb: (view: PetView) => void): void;
  setInteractive(on: boolean): void;
  dragStart(): void; dragMove(): void; dragEnd(): void;
  click(): void;
  menu(): void;
}
// IPC channels (renderer -> main): 'interactive' (boolean), 'drag-start', 'drag-move', 'drag-end', 'click', 'menu'
// IPC channel (main -> renderer): 'view' (PetView)

// src/renderer/layout.ts
export interface Box { x: number; y: number; w: number; h: number }
export function inside(px: number, py: number, b: Box): boolean;
export function wrapText(measure: (s: string) => number, text: string, maxWidth: number, maxLines: number): string[];
```

- [ ] **Step 1: Write the failing test `tests/renderer/layout.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { inside, wrapText } from '../../src/renderer/layout';

const measure = (s: string) => s.length * 10;

describe('inside', () => {
  it('tests points against a box, edges included on the left/top only', () => {
    const b = { x: 10, y: 10, w: 20, h: 20 };
    expect(inside(10, 10, b)).toBe(true);
    expect(inside(29, 29, b)).toBe(true);
    expect(inside(30, 15, b)).toBe(false);
    expect(inside(5, 15, b)).toBe(false);
  });
});

describe('wrapText', () => {
  it('wraps on spaces to fit the width', () => {
    expect(wrapText(measure, 'aaa bbb ccc', 70, 5)).toEqual(['aaa bbb', 'ccc']);
  });
  it('keeps explicit newlines', () => {
    expect(wrapText(measure, 'one\ntwo', 100, 5)).toEqual(['one', 'two']);
  });
  it('limits lines and marks the cut with an ellipsis', () => {
    expect(wrapText(measure, 'aa bb cc dd', 20, 2)).toEqual(['aa', 'bb…']);
  });
  it('hard-cuts a single word longer than the width', () => {
    expect(wrapText(measure, 'abcdefghij', 50, 3)).toEqual(['abcde', 'fghij']);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/renderer/layout.test.ts`
Expected: FAIL, cannot resolve `../../src/renderer/layout`.

- [ ] **Step 3: Create `src/renderer/layout.ts`**

```ts
export interface Box { x: number; y: number; w: number; h: number }

export function inside(px: number, py: number, b: Box): boolean {
  return px >= b.x && px < b.x + b.w && py >= b.y && py < b.y + b.h;
}

export function wrapText(measure: (s: string) => number, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let w = word;
      while (measure(w) > maxWidth && w.length > 1) {
        let cut = w.length - 1;
        while (cut > 1 && measure(w.slice(0, cut)) > maxWidth) cut--;
        if (line) { lines.push(line); line = ''; }
        lines.push(w.slice(0, cut));
        w = w.slice(cut);
      }
      const candidate = line ? `${line} ${w}` : w;
      if (measure(candidate) <= maxWidth) line = candidate;
      else { lines.push(line); line = w; }
    }
    lines.push(line);
  }
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1]}…`;
    return kept;
  }
  return lines;
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/renderer/layout.test.ts`
Expected: all PASS.

- [ ] **Step 5: Copy the mascot renderer**

```bash
cp docs/spine/plans/assets/mascot.js src/renderer/mascot.js
```

Do not change its drawing code. It is a line-for-line port of `Sources/Mascot.swift` and was checked visually in a browser.

- [ ] **Step 6: Create `src/renderer/mascot.d.ts`**

```ts
export interface Bounds { x: number; y: number; w: number; h: number }
export interface MascotScene { mood: 'idle' | 'working' | 'waiting' | 'done'; t: number }
export function render(c: CanvasRenderingContext2D, bounds: Bounds, scene: MascotScene, compact: boolean): void;
```

- [ ] **Step 7: Create `src/main/preload.ts`**

```ts
import { contextBridge, ipcRenderer } from 'electron';
import type { PetView } from '../shared/types';

contextBridge.exposeInMainWorld('pet', {
  onView: (cb: (view: PetView) => void) => ipcRenderer.on('view', (_e, view: PetView) => cb(view)),
  setInteractive: (on: boolean) => ipcRenderer.send('interactive', on),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragMove: () => ipcRenderer.send('drag-move'),
  dragEnd: () => ipcRenderer.send('drag-end'),
  click: () => ipcRenderer.send('click'),
  menu: () => ipcRenderer.send('menu'),
});
```

- [ ] **Step 8: Create `src/renderer/global.d.ts`**

```ts
import type { PetView } from '../shared/types';

declare global {
  interface Window {
    pet: {
      onView(cb: (view: PetView) => void): void;
      setInteractive(on: boolean): void;
      dragStart(): void;
      dragMove(): void;
      dragEnd(): void;
      click(): void;
      menu(): void;
    };
  }
}
export {};
```

- [ ] **Step 9: Create `src/renderer/index.html`**

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'unsafe-inline'">
  <title>Claude Pet</title>
  <style>
    html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; user-select: none; }
    canvas { display: block; }
  </style>
</head>
<body>
  <canvas id="pet"></canvas>
  <script src="renderer.js"></script>
</body>
</html>
```

- [ ] **Step 10: Create `src/renderer/index.ts`**

```ts
import { render } from './mascot';
import { inside, wrapText, type Box } from './layout';
import type { PetState, PetView } from '../shared/types';

const W = 560;
const H = 170;
const STRIP: Box = { x: 0, y: 110, w: W, h: 60 };     // the mascot row, bottom of the window
const PET: Box = { x: 0, y: 110, w: 130, h: 60 };     // same as PET_RECT in src/main/settings.ts
const S0 = STRIP.h / 110;                              // mascot units -> px (110 units visible)
const TEXT_X = 8 + 228 * S0 + 10;
const TEXT_Y = STRIP.y + STRIP.h / 2;
const FONT = '"Segoe UI", -apple-system, "SF Pro Text", system-ui, sans-serif';
const TITLE_FONT = `600 15px ${FONT}`;
const DETAIL_FONT = `400 13px ${FONT}`;
const BUBBLE_FONT = `400 13px ${FONT}`;
const CLAY = '#D97757';

const MOOD: Record<PetState, 'idle' | 'working' | 'waiting' | 'done'> = { ready: 'idle', working: 'working', waiting: 'waiting', done: 'done' };

const canvas = document.getElementById('pet') as HTMLCanvasElement;
const c = canvas.getContext('2d')!;
let view: PetView = { mood: 'ready', title: 'Ready', detail: 'Waiting for your prompt', full: 'Ready · Waiting for your prompt', since: Date.now(), sessionCount: 0 };
let hovered = false;
let interactive = false;
let textBox: Box = { x: TEXT_X, y: TEXT_Y - 12, w: 0, h: 24 };
let bubbleBox: Box | null = null;

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
}

function fitText(text: string, maxW: number): string {
  if (c.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length && c.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

function drawStatus(t: number): void {
  c.save();
  c.textBaseline = 'middle';
  c.shadowColor = 'rgba(0,0,0,0.85)';
  c.shadowBlur = 4;
  c.font = TITLE_FONT;
  c.fillStyle = '#ffffff';
  const dots = view.mood === 'working' ? '.'.repeat(Math.floor(t * 2.5) % 4) : '';
  const title = view.title + dots;
  c.fillText(title, TEXT_X, TEXT_Y);
  const titleW = view.mood === 'working' ? c.measureText(`${view.title}...`).width : c.measureText(title).width;
  const detailX = TEXT_X + titleW + 10;
  c.font = DETAIL_FONT;
  c.fillStyle = 'rgba(255,255,255,0.8)';
  const detail = fitText(view.detail, W - 8 - detailX);
  c.fillText(detail, detailX, TEXT_Y + 0.5);
  textBox = { x: TEXT_X, y: TEXT_Y - 12, w: detailX + c.measureText(detail).width - TEXT_X, h: 24 };
  c.restore();
}

function drawBadge(): void {
  if (view.sessionCount < 2) return;
  const x = 80;
  const y = STRIP.y + 6;
  c.save();
  c.fillStyle = CLAY;
  c.beginPath();
  c.arc(x, y, 9, 0, Math.PI * 2);
  c.fill();
  c.font = `700 11px ${FONT}`;
  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(view.sessionCount), x, y + 0.5);
  c.restore();
}

function drawBubble(): void {
  bubbleBox = null;
  if (!hovered || !view.full) return;
  c.save();
  c.font = BUBBLE_FONT;
  const lines = wrapText((s) => c.measureText(s).width, view.full, 380, 5);
  const lineH = 18;
  const w = Math.max(...lines.map((l) => c.measureText(l).width)) + 20;
  const h = lines.length * lineH + 14;
  const box: Box = { x: 8, y: STRIP.y - 6 - h, w, h };
  c.fillStyle = 'rgba(24,24,24,0.94)';
  c.beginPath();
  c.roundRect(box.x, box.y, box.w, box.h, 8);
  c.fill();
  c.fillStyle = '#ffffff';
  c.textBaseline = 'top';
  lines.forEach((l, i) => c.fillText(l, box.x + 10, box.y + 7 + i * lineH));
  bubbleBox = box;
  c.restore();
}

function frame(): void {
  const dpr = window.devicePixelRatio || 1;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  const t = Math.max(0, (Date.now() - view.since) / 1000);
  render(c, STRIP, { mood: MOOD[view.mood], t }, false);
  drawStatus(t);
  drawBadge();
  drawBubble();
  requestAnimationFrame(frame);
}

function overContent(x: number, y: number): boolean {
  return inside(x, y, PET) || inside(x, y, textBox) || (bubbleBox !== null && inside(x, y, bubbleBox));
}

// Pointer: the window ignores the mouse (clicks pass through) except over the mascot, text or bubble.
let down = false;
let dragging = false;
let startX = 0;
let startY = 0;

window.addEventListener('mousemove', (e) => {
  const over = overContent(e.clientX, e.clientY);
  hovered = over || dragging;
  if (!down && over !== interactive) {
    interactive = over;
    window.pet.setInteractive(over);
  }
  if (down && !dragging && Math.hypot(e.screenX - startX, e.screenY - startY) > 4) {
    dragging = true;
    window.pet.dragStart();
  }
  if (dragging) window.pet.dragMove();
});
window.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  down = true;
  dragging = false;
  startX = e.screenX;
  startY = e.screenY;
});
window.addEventListener('mouseup', (e) => {
  if (e.button !== 0 || !down) return;
  down = false;
  if (dragging) { dragging = false; window.pet.dragEnd(); return; }
  if (inside(e.clientX, e.clientY, PET) || inside(e.clientX, e.clientY, textBox)) window.pet.click();
});
window.addEventListener('mouseleave', () => {
  if (down) return;
  hovered = false;
  if (interactive) { interactive = false; window.pet.setInteractive(false); }
});
window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.pet.menu();
});

window.pet.onView((v) => { view = v; });
window.addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);
```

- [ ] **Step 11: Type check and build**

Run: `npm run typecheck` then `npm run build`
Expected: `tsc` exits 0; `dist/renderer.js`, `dist/preload.js` and `dist/index.html` exist.

- [ ] **Step 12: Commit**

```bash
git add src/renderer src/main/preload.ts tests/renderer
git commit -m "feat: draw the pet window with the canvas mascot"
```

---

### Task 10: Jump to the session's window

**Files:**
- Create: `src/main/jump/choose.ts`, `src/main/jump/windows.ts`, `src/main/jump/mac.ts`, `src/main/jump/index.ts`
- Test: `tests/main/jump.test.ts`

**Interfaces:**
- Consumes: `SessionRecord` (Task 2)
- Produces:

```ts
// src/main/jump/choose.ts
export interface WinInfo { handle: unknown; pid: number }
export function chooseWindow(chain: number[], windows: WinInfo[]): WinInfo | null;
// src/main/jump/index.ts
export function jumpTo(session: SessionRecord): Promise<boolean>;
```

`chooseWindow` walks the chain from the nearest ancestor outwards and returns the first window owned by that process.

- [ ] **Step 1: Write the failing test `tests/main/jump.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { chooseWindow } from '../../src/main/jump/choose';

describe('chooseWindow', () => {
  const windows = [
    { handle: 'explorer', pid: 100 },
    { handle: 'terminal', pid: 200 },
    { handle: 'console', pid: 300 },
  ];
  it('picks the nearest ancestor that owns a window', () => {
    expect(chooseWindow([500, 400, 300, 200, 100], windows)?.handle).toBe('console');
    expect(chooseWindow([500, 400, 200, 100], windows)?.handle).toBe('terminal');
  });
  it('returns null when no ancestor has a window', () => {
    expect(chooseWindow([500, 400], windows)).toBeNull();
    expect(chooseWindow([], windows)).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/main/jump.test.ts`
Expected: FAIL, cannot resolve `../../src/main/jump/choose`.

- [ ] **Step 3: Create `src/main/jump/choose.ts`**

```ts
export interface WinInfo { handle: unknown; pid: number }

export function chooseWindow(chain: number[], windows: WinInfo[]): WinInfo | null {
  for (const pid of chain) {
    const w = windows.find((x) => x.pid === pid);
    if (w) return w;
  }
  return null;
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/main/jump.test.ts`
Expected: PASS.

- [ ] **Step 5: Create `src/main/jump/windows.ts`**

```ts
import koffi from 'koffi';
import type { WinInfo } from './choose';

const user32 = koffi.load('user32.dll');
const EnumWindowsProc = koffi.proto('bool __stdcall EnumWindowsProc(void *hwnd, intptr_t lParam)');
const EnumWindows = user32.func('bool __stdcall EnumWindows(EnumWindowsProc *cb, intptr_t lParam)');
const GetWindowThreadProcessId = user32.func('uint32_t __stdcall GetWindowThreadProcessId(void *hwnd, _Out_ uint32_t *pid)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(void *hwnd)');
const GetWindow = user32.func('void * __stdcall GetWindow(void *hwnd, uint32_t cmd)');
const GetWindowTextLengthW = user32.func('int __stdcall GetWindowTextLengthW(void *hwnd)');
const IsIconic = user32.func('bool __stdcall IsIconic(void *hwnd)');
const ShowWindow = user32.func('bool __stdcall ShowWindow(void *hwnd, int cmd)');
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(void *hwnd)');
const AllowSetForegroundWindow = user32.func('bool __stdcall AllowSetForegroundWindow(uint32_t pid)');
const keybd_event = user32.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)');

const GW_OWNER = 4;
const SW_RESTORE = 9;
const VK_MENU = 0x12;
const KEYEVENTF_KEYUP = 0x2;
const ASFW_ANY = 0xffffffff;

/** Visible, unowned, titled top-level windows: the ones a user would call "the app window". */
export function listWindows(): WinInfo[] {
  const out: WinInfo[] = [];
  const cb = koffi.register((hwnd: unknown) => {
    if (IsWindowVisible(hwnd) && !GetWindow(hwnd, GW_OWNER) && GetWindowTextLengthW(hwnd) > 0) {
      const pid = [0];
      GetWindowThreadProcessId(hwnd, pid);
      out.push({ handle: hwnd, pid: pid[0] });
    }
    return true;
  }, koffi.pointer(EnumWindowsProc));
  try { EnumWindows(cb, 0); } finally { koffi.unregister(cb); }
  return out;
}

export function focusWindow(hwnd: unknown): boolean {
  if (IsIconic(hwnd)) ShowWindow(hwnd, SW_RESTORE);
  AllowSetForegroundWindow(ASFW_ANY);
  if (SetForegroundWindow(hwnd)) return true;
  // Windows refuses focus changes from background apps; a synthetic Alt press lifts that lock.
  keybd_event(VK_MENU, 0, 0, 0);
  keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, 0);
  return SetForegroundWindow(hwnd);
}
```

- [ ] **Step 6: Create `src/main/jump/mac.ts`**

```ts
import { execFile } from 'node:child_process';

function activate(pid: number): Promise<boolean> {
  const script = `tell application "System Events" to set frontmost of (first process whose unix id is ${Math.trunc(pid)} and background only is false) to true`;
  return new Promise((resolve) => {
    execFile('osascript', ['-e', script], { timeout: 3000 }, (err) => resolve(!err));
  });
}

/** Activates the nearest ancestor that is a regular (foreground) app. Untested on the dev machine. */
export async function focusChainMac(chain: number[]): Promise<boolean> {
  for (const pid of chain) {
    if (await activate(pid)) return true;
  }
  return false;
}
```

- [ ] **Step 7: Create `src/main/jump/index.ts`**

```ts
import type { SessionRecord } from '../../shared/types';
import { chooseWindow } from './choose';

export async function jumpTo(session: SessionRecord): Promise<boolean> {
  try {
    if (process.platform === 'win32') {
      const { focusWindow, listWindows } = await import('./windows');
      const win = chooseWindow(session.pidChain, listWindows());
      return win ? focusWindow(win.handle) : false;
    }
    if (process.platform === 'darwin') {
      const { focusChainMac } = await import('./mac');
      return focusChainMac(session.pidChain);
    }
  } catch {
    return false;
  }
  return false;
}
```

- [ ] **Step 8: Type check and build**

Run: `npm run typecheck` then `npm run build`
Expected: `tsc` exits 0. If `koffi` has no bundled types, add `src/main/jump/koffi.d.ts` with `declare module 'koffi';` and rerun.

- [ ] **Step 9: Commit**

```bash
git add src/main/jump tests/main/jump.test.ts
git commit -m "feat: jump to the Claude session's window on click"
```

---

### Task 11: AI summaries

**Files:**
- Create: `src/main/summary/transcript.ts`, `src/main/summary/run.ts`, `src/main/summary/cache.ts`
- Test: `tests/main/summary.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks
- Produces:

```ts
// transcript.ts
export interface LastTurn { prompt: string; tools: string[]; reply: string }
export function parseLastTurn(jsonl: string): LastTurn | null;
export function firstLine(text: string, max?: number): string;     // default max 120
export function buildSummaryPrompt(turn: LastTurn, cap?: number): string; // default cap 8000
export function cleanSummary(out: string): string | null;            // max 100 chars
// run.ts
export interface RunOptions { command?: string; args?: string[]; shell?: boolean; timeoutMs?: number; env?: NodeJS.ProcessEnv }
export function runSummary(prompt: string, opts?: RunOptions): Promise<string | null>;
// cache.ts
export class SummaryCache {
  constructor(file: string);
  get(key: string): string | undefined;
  set(key: string, text: string): void;   // writes the file
}
export function summaryKey(sessionId: string, workStart: number): string; // `${sessionId}:${workStart}`
```

- [ ] **Step 1: Write the failing test `tests/main/summary.test.ts`**

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSummaryPrompt, cleanSummary, firstLine, parseLastTurn } from '../../src/main/summary/transcript';
import { runSummary } from '../../src/main/summary/run';
import { SummaryCache, summaryKey } from '../../src/main/summary/cache';

const line = (o: object) => JSON.stringify(o);
const transcript = [
  line({ type: 'user', message: { role: 'user', content: 'old prompt' } }),
  line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'old reply' }] } }),
  line({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Fix the login bug' }] } }),
  line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Read', input: {} }] } }),
  line({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content: 'file text' }] } }),
  line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Edit', input: {} }] } }),
  line({ type: 'user', isMeta: true, message: { role: 'user', content: 'meta note' } }),
  line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: '\n\nFixed it.\nThe token check used < instead of <=.' }] } }),
  'not json',
].join('\n');

describe('parseLastTurn', () => {
  it('takes the last real prompt, the tools used and the final reply', () => {
    expect(parseLastTurn(transcript)).toEqual({ prompt: 'Fix the login bug', tools: ['Read', 'Edit'], reply: 'Fixed it.\nThe token check used < instead of <=.' });
  });
  it('returns null without a prompt', () => {
    expect(parseLastTurn('')).toBeNull();
  });
});

describe('text helpers', () => {
  it('firstLine skips blank lines and caps length', () => {
    expect(firstLine('\n\n  Hello there\nmore')).toBe('Hello there');
    expect(firstLine('x'.repeat(200), 10)).toBe('xxxxxxxxx…');
  });
  it('buildSummaryPrompt includes the parts and respects the cap', () => {
    const p = buildSummaryPrompt({ prompt: 'Fix bug', tools: ['Edit'], reply: 'Done' });
    expect(p).toContain('Fix bug');
    expect(p).toContain('Edit');
    expect(p).toContain('Done');
    expect(p).toContain('12 words');
    expect(buildSummaryPrompt({ prompt: 'p'.repeat(20000), tools: [], reply: 'r'.repeat(20000) }).length).toBeLessThanOrEqual(8000);
  });
  it('cleanSummary keeps one clean line', () => {
    expect(cleanSummary('  "Fixed the login bug."  \nextra')).toBe('Fixed the login bug.');
    expect(cleanSummary('Summary: Added tests')).toBe('Added tests');
    expect(cleanSummary('`Refactored hook`')).toBe('Refactored hook');
    expect(cleanSummary('   \n  ')).toBeNull();
    expect(cleanSummary('w '.repeat(100))!.length).toBeLessThanOrEqual(100);
  });
});

describe('runSummary', () => {
  const node = process.execPath;
  it('returns the cleaned output of the command, reading the prompt from stdin', async () => {
    const script = 'let d="";process.stdin.on("data",c=>d+=c);process.stdin.on("end",()=>console.log(JSON.stringify("Got "+d.trim())))';
    expect(await runSummary('hello', { command: node, args: ['-e', script] })).toBe('Got hello');
  });
  it('sets CLAUDE_PET_INTERNAL for the child', async () => {
    const script = 'process.stdin.resume();process.stdin.on("end",()=>console.log(process.env.CLAUDE_PET_INTERNAL))';
    expect(await runSummary('x', { command: node, args: ['-e', script] })).toBe('1');
  });
  it('returns null on timeout, failure or a missing command', async () => {
    expect(await runSummary('x', { command: node, args: ['-e', 'setTimeout(()=>{},5000)'], timeoutMs: 200 })).toBeNull();
    expect(await runSummary('x', { command: node, args: ['-e', 'process.exit(3)'] })).toBeNull();
    expect(await runSummary('x', { command: 'definitely-not-a-command-xyz', args: [] })).toBeNull();
  });
});

describe('SummaryCache', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pet-sum-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  it('persists summaries by session and task', () => {
    const f = join(dir, 'summaries.json');
    new SummaryCache(f).set(summaryKey('s1', 42), 'Fixed bug');
    expect(new SummaryCache(f).get('s1:42')).toBe('Fixed bug');
    expect(new SummaryCache(join(dir, 'none.json')).get('s1:42')).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/main/summary.test.ts`
Expected: FAIL, cannot resolve the summary modules.

- [ ] **Step 3: Create `src/main/summary/transcript.ts`**

```ts
export interface LastTurn { prompt: string; tools: string[]; reply: string }

type Block = { type?: string; text?: string; name?: string };
type Entry = { type?: string; isMeta?: boolean; message?: { content?: string | Block[] } };

function userText(e: Entry): string | null {
  if (e.type !== 'user' || e.isMeta) return null;
  const c = e.message?.content;
  if (typeof c === 'string') return c.trim() || null;
  if (!Array.isArray(c) || c.some((b) => b.type === 'tool_result')) return null;
  const text = c.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('\n').trim();
  return text || null;
}

export function parseLastTurn(jsonl: string): LastTurn | null {
  const entries: Entry[] = [];
  for (const l of jsonl.split(/\r?\n/)) {
    if (!l.trim()) continue;
    try { entries.push(JSON.parse(l) as Entry); } catch { /* skip */ }
  }
  let start = -1;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (userText(entries[i]) !== null) { start = i; break; }
  }
  if (start < 0) return null;
  const prompt = userText(entries[start]) ?? '';
  const tools: string[] = [];
  let reply = '';
  for (const e of entries.slice(start + 1)) {
    if (e.type !== 'assistant' || !Array.isArray(e.message?.content)) continue;
    for (const b of e.message!.content as Block[]) {
      if (b.type === 'tool_use' && b.name) tools.push(b.name);
    }
    const text = (e.message!.content as Block[]).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('\n').trim();
    if (text) reply = text;
  }
  return { prompt, tools, reply };
}

export function firstLine(text: string, max = 120): string {
  const line = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

const INSTRUCTION = 'Summarise what the assistant did in this coding session turn, in one line of 12 words or less. '
  + 'Past tense, no preamble, no quotes. Reply with the line only.';

export function buildSummaryPrompt(turn: LastTurn, cap = 8000): string {
  const tools = turn.tools.length ? [...new Set(turn.tools)].join(', ') : 'none';
  const head = `${INSTRUCTION}\n\nTools used: ${tools}\n\n`;
  const room = Math.max(0, cap - head.length - 40);
  const promptPart = turn.prompt.slice(0, Math.floor(room / 3));
  const replyPart = turn.reply.slice(0, room - promptPart.length);
  return `${head}User asked:\n${promptPart}\n\nAssistant replied:\n${replyPart}`.slice(0, cap);
}

export function cleanSummary(out: string): string | null {
  let line = out.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
  line = line.replace(/^summary:\s*/i, '').replace(/^["'`]+|["'`]+$/g, '').trim();
  if (!line) return null;
  return line.length > 100 ? `${line.slice(0, 99)}…` : line;
}
```

- [ ] **Step 4: Create `src/main/summary/run.ts`**

```ts
import { spawn } from 'node:child_process';
import { cleanSummary } from './transcript';

export interface RunOptions { command?: string; args?: string[]; shell?: boolean; timeoutMs?: number; env?: NodeJS.ProcessEnv }

export function runSummary(prompt: string, opts: RunOptions = {}): Promise<string | null> {
  const command = opts.command ?? 'claude';
  const args = opts.args ?? ['-p', '--model', 'haiku'];
  // Only the fixed default `claude` command uses a shell (so claude.cmd resolves on Windows).
  // The prompt always goes on stdin, never on the command line.
  const shell = opts.shell ?? (opts.command === undefined && process.platform === 'win32');
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    const finish = (v: string | null) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(command, args, { shell, windowsHide: true, env: { ...process.env, ...opts.env, CLAUDE_PET_INTERNAL: '1' } });
    } catch {
      resolve(null);
      return;
    }
    const timer = setTimeout(() => { child.kill(); finish(null); }, opts.timeoutMs ?? 30_000);
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (c: string) => { out += c; });
    child.on('error', () => finish(null));
    child.on('close', (code) => finish(code === 0 ? cleanSummary(out) : null));
    child.stdin?.on('error', () => { /* child exited early */ });
    child.stdin?.end(prompt);
  });
}
```

- [ ] **Step 5: Create `src/main/summary/cache.ts`**

```ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const summaryKey = (sessionId: string, workStart: number): string => `${sessionId}:${workStart}`;

export class SummaryCache {
  private map: Record<string, string> = {};

  constructor(private file: string) {
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8')) as unknown;
      if (raw && typeof raw === 'object') {
        for (const [k, v] of Object.entries(raw)) if (typeof v === 'string') this.map[k] = v;
      }
    } catch { /* start empty */ }
  }

  get(key: string): string | undefined {
    return this.map[key];
  }

  set(key: string, text: string): void {
    this.map[key] = text;
    const keys = Object.keys(this.map);
    for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete this.map[k]; // keep the newest 200
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.map));
  }
}
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run tests/main/summary.test.ts` then `npm run typecheck`
Expected: all PASS; `tsc` exits 0.

- [ ] **Step 7: Commit**

```bash
git add src/main/summary tests/main/summary.test.ts
git commit -m "feat: write AI summaries of finished Claude tasks"
```

---

### Task 12: Main process wiring

**Files:**
- Create: `src/main/index.ts`

**Interfaces:**
- Consumes: `sessionsDir`, `settingsFile`, `summariesFile`, `pidFile`, `petDir` (Task 1); `effectiveState`, `isStale`, `pickMostUrgent`, `SeenMap` (Task 3); `buildView`, `sessionLabel` (Task 4); `SessionWatcher` (Task 7); `loadSettings`, `saveSettings`, `placeWindow`, `WINDOW_SIZE` (Task 8); preload IPC channels (Task 9); `jumpTo` (Task 10); `parseLastTurn`, `firstLine`, `buildSummaryPrompt`, `runSummary`, `SummaryCache`, `summaryKey` (Task 11)
- Produces: the running app (`npm start`)

- [ ] **Step 1: Create `src/main/index.ts`**

```ts
import { app, BrowserWindow, ipcMain, Menu, screen, type MenuItemConstructorOptions } from 'electron';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { petDir, pidFile, sessionsDir, settingsFile, summariesFile } from '../shared/paths';
import { buildView, sessionLabel } from '../shared/status';
import type { SessionRecord } from '../shared/types';
import { effectiveState, isStale, pickMostUrgent, type SeenMap } from '../shared/urgency';
import { jumpTo } from './jump';
import { SessionWatcher } from './sessions';
import { WINDOW_SIZE, loadSettings, placeWindow, saveSettings, type PetSettings } from './settings';
import { SummaryCache, summaryKey } from './summary/cache';
import { runSummary } from './summary/run';
import { buildSummaryPrompt, firstLine, parseLastTurn } from './summary/transcript';

let win: BrowserWindow | null = null;
let settings: PetSettings;
let sessions: SessionRecord[] = [];
let live: SessionRecord[] = [];
let top: SessionRecord | null = null;
const seen: SeenMap = {};
const summaries = new SummaryCache(summariesFile());
const fallbackText = new Map<string, string>();
const inFlight = new Set<string>();
const failed = new Set<string>();
let dragOffset = { x: 0, y: 0 };

function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

function readTurn(s: SessionRecord) {
  try { return parseLastTurn(readFileSync(s.transcriptPath, 'utf8')); } catch { return null; }
}

function doneText(s: SessionRecord): string | null {
  const key = summaryKey(s.sessionId, s.workStart);
  const cached = summaries.get(key);
  if (cached) return cached;
  if (!fallbackText.has(key)) {
    const turn = readTurn(s);
    fallbackText.set(key, turn ? firstLine(turn.reply) : '');
  }
  return fallbackText.get(key) || null;
}

function ensureSummaries(): void {
  if (!settings.summaries) return;
  for (const s of live) {
    if (s.state !== 'done' || !s.transcriptPath) continue;
    const key = summaryKey(s.sessionId, s.workStart);
    if (summaries.get(key) || inFlight.has(key) || failed.has(key)) continue;
    const turn = readTurn(s);
    if (!turn) { failed.add(key); continue; }
    inFlight.add(key);
    void runSummary(buildSummaryPrompt(turn)).then((text) => {
      inFlight.delete(key);
      if (text) summaries.set(key, text); else failed.add(key);
      refresh();
    });
  }
}

function refresh(): void {
  const now = Date.now();
  live = sessions.filter((s) => !isStale(s, now, alive));
  top = pickMostUrgent(live, now, seen);
  const eff = top ? effectiveState(top, now, seen) : 'ready';
  const view = buildView(top, eff, now, live.length, top && eff === 'done' ? doneText(top) : null);
  win?.webContents.send('view', view);
  ensureSummaries();
}

function jump(s: SessionRecord): void {
  seen[s.sessionId] = Date.now();
  void jumpTo(s);
  refresh();
}

function showMenu(): void {
  if (!win) return;
  const now = Date.now();
  const items: MenuItemConstructorOptions[] = live.length
    ? live.map((s) => ({ label: sessionLabel(s, effectiveState(s, now, seen)), click: () => jump(s) }))
    : [{ label: 'No Claude Code sessions', enabled: false }];
  items.push(
    { type: 'separator' },
    {
      label: 'AI summaries', type: 'checkbox', checked: settings.summaries,
      click: () => { settings.summaries = !settings.summaries; saveSettings(settingsFile(), settings); refresh(); },
    },
    { label: 'Hide for 1 hour', click: () => { win?.hide(); setTimeout(() => win?.showInactive(), 60 * 60_000); } },
    { label: 'Quit Claude Pet', click: () => app.quit() },
  );
  Menu.buildFromTemplate(items).popup({ window: win });
}

function createWindow(): void {
  const displays = screen.getAllDisplays().map((d) => d.workArea);
  const saved = settings.x !== null && settings.y !== null ? { x: settings.x, y: settings.y } : null;
  const pos = placeWindow(saved, displays, screen.getPrimaryDisplay().workArea);
  win = new BrowserWindow({
    ...WINDOW_SIZE, ...pos,
    transparent: true, frame: false, resizable: false, movable: true, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false, focusable: false, show: false, backgroundColor: '#00000000',
    webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });
  win.once('ready-to-show', () => { win?.showInactive(); refresh(); });
  void win.loadFile(join(__dirname, 'index.html'));
}

function registerIpc(): void {
  ipcMain.on('interactive', (_e, on: boolean) => win?.setIgnoreMouseEvents(!on, { forward: true }));
  ipcMain.on('drag-start', () => {
    if (!win) return;
    const c = screen.getCursorScreenPoint();
    const [x, y] = win.getPosition();
    dragOffset = { x: c.x - x, y: c.y - y };
  });
  ipcMain.on('drag-move', () => {
    const c = screen.getCursorScreenPoint();
    win?.setPosition(c.x - dragOffset.x, c.y - dragOffset.y);
  });
  ipcMain.on('drag-end', () => {
    if (!win) return;
    const [x, y] = win.getPosition();
    settings.x = x;
    settings.y = y;
    saveSettings(settingsFile(), settings);
  });
  ipcMain.on('click', () => { if (top) jump(top); });
  ipcMain.on('menu', showMenu);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => win?.showInactive());
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => rmSync(pidFile(), { force: true }));
  void app.whenReady().then(() => {
    if (process.platform === 'darwin') app.dock?.hide();
    mkdirSync(petDir(), { recursive: true });
    writeFileSync(pidFile(), String(process.pid));
    settings = loadSettings(settingsFile());
    registerIpc();
    createWindow();
    new SessionWatcher(sessionsDir(), (list) => { sessions = list; refresh(); }).start();
    setInterval(refresh, 1000);
  });
}
```

- [ ] **Step 2: Type check, test and build**

Run: `npm run typecheck`, `npm test`, `npm run build`
Expected: `tsc` exits 0; all tests PASS; `dist/main.js` exists.

- [ ] **Step 3: Smoke run**

Run: `npm start`
Expected: the pet appears at the bottom-right of the primary screen showing "Ready · Waiting for your prompt", with no window frame or background. Hovering the mascot shows the bubble. Right-click shows the menu with "No Claude Code sessions" and "Quit Claude Pet". Quit closes it and deletes `~/.claude/claude-pet/pet.pid`.

- [ ] **Step 4: Commit**

```bash
git add src/main/index.ts
git commit -m "feat: wire up the Claude Pet desktop app"
```

---

### Task 13: README, license credit and end-to-end check

**Files:**
- Modify: `README.md` (full rewrite), `LICENSE` (add a line)

**Interfaces:**
- Consumes: everything above
- Produces: documentation and a verified install

- [ ] **Step 1: Add the fork's copyright line to `LICENSE`**, directly below `Copyright (c) 2026 Janelle Tan`:

```
Copyright (c) 2026 CodeByLiad
```

- [ ] **Step 2: Replace `README.md`**

````markdown
# Claude Pet

A little Claude that lives on your desktop and shows what Claude Code is doing.

It floats on top of every window, with no background: just the pet and one line of text. It shows when Claude is working, when it needs you, and a short summary when it's done. Drag it anywhere. Click it to jump to the Claude Code session.

Works on Windows and macOS.

## What it shows

| State | The pet | The text |
|---|---|---|
| Ready | Walks around and looks about | Waiting for your prompt |
| Working | Hammers and builds a wall | What Claude is doing, e.g. "Editing main.ts · 2m 14s" |
| Needs you | Shrugs under a bouncing "?" | What Claude is asking, e.g. "Allow Bash: git push?" |
| Done | Stomps with confetti, then waves a flag | A short AI summary of what Claude did |

With several Claude Code sessions running, the pet shows the one that needs you most, plus a badge with the number of sessions.

## Using it

- **Click** the pet to jump to that session's window.
- **Hover** to see the full text.
- **Drag** it anywhere. It remembers where you left it.
- **Right-click** for every session, AI summaries on/off, Hide for 1 hour, and Quit.

Jumping brings the right window to the front: a PowerShell or cmd window, Windows Terminal, VS Code or Cursor, or the Claude desktop app. It can't pick the exact tab or terminal pane yet.

## AI summaries

When Claude finishes, the pet asks Claude Haiku for a one-line summary using your own Claude Code login (`claude -p`). This uses a small amount of your plan's usage. Until the summary arrives, or if it fails, the pet shows the first line of Claude's reply. Turn summaries off from the right-click menu.

## Install

You need [Node.js](https://nodejs.org) 20 or later and Claude Code.

```bash
git clone https://github.com/CodeByLiad/Claude-Pet.git
cd Claude-Pet
npm install
npm run setup
```

Setup builds the app, copies the hook to `~/.claude/claude-pet/` and adds it to `~/.claude/settings.json`. It backs up your settings first and leaves your other hooks alone.

The pet opens by itself the next time you start Claude Code. To open it now: `npm start`.

## Uninstall

```bash
npm run setup -- --uninstall
```

## Development

```bash
npm test          # unit tests (Vitest)
npm run typecheck # TypeScript
npm start         # build and run the pet
```

## Credits

Claude Pet started as a fork of [Touchbar Claude](https://github.com/nokzon/touchbar-claude) by Janelle Tan. The mascot and its animations come from that project.

## License

[MIT](LICENSE)
````

- [ ] **Step 3: Full test run**

Run: `npm run typecheck` and `npm test`
Expected: `tsc` exits 0; every test file PASSES.

- [ ] **Step 4: Install for real and check end to end on Windows**

Run: `npm run setup`
Then check each item and note the result:
1. `~/.claude/settings.json` has seven `claude-pet/hook.js` entries and your earlier hooks are still there. A `settings.json.claude-pet-backup-*` file exists.
2. Start `claude` in Windows Terminal. The pet appears within a few seconds, showing Ready.
3. Ask Claude to read a file. The pet hammers and shows "Reading <file> · Ns".
4. Ask for something that needs permission (for example a `git push --dry-run` with Bash not pre-approved). The pet shrugs and shows "Allow Bash: …?".
5. When Claude finishes, the pet stomps, then shows a short summary within about 15 seconds.
6. Click a different app, then click the pet: the Windows Terminal window comes to the front.
7. Start a second `claude` in a plain PowerShell window. The badge shows 2. Right-click lists both sessions; clicking each one focuses its window.
8. Drag the pet to another place, quit from the menu, run `npm start`: it reopens where you left it.
9. While the pet is idle, click through the empty area around it: the app underneath gets the click.
10. Exit both Claude sessions: the badge disappears and the pet shows Ready.

- [ ] **Step 5: Commit**

```bash
git add README.md LICENSE
git commit -m "docs: rewrite README for Claude Pet"
```

---

## Self-review

- Spec coverage: hook events and session file (Tasks 2, 5); internal-call skip (Task 5); window behaviour, drag, hover, badge, right-click menu, single instance, stays in Ready (Tasks 9, 12); most urgent session, Done expiry, stale dropping (Task 3, used in Task 12); jump on Windows and macOS (Task 10); AI summaries with fallback, timeout and cap (Task 11, wired in Task 12); setup and uninstall with backup (Task 6); repo changes and README credit (Tasks 1, 13); testing and the manual Windows check (all tasks, Task 13).
- Deviation from the spec, deliberate: summaries are cached in `~/.claude/claude-pet/summaries.json` keyed by session and task, not inside the session file. This keeps the rule that only the hook writes session files, so the hook and the pet never overwrite each other.
- Not covered by automated tests: the Electron window, IPC, Win32 focus and macOS `osascript`. These are checked in Task 12 Step 3 and Task 13 Step 4. macOS needs a manual check on a Mac.
