# Claude Pet — design

Date: 2026-12-02
Status: approved by the repo owner (CodeByLiad) on 2026-12-02

## Goal

A desktop pet for Claude Code. A small Claude mascot floats on top of every window, with no background, and shows what Claude is doing, what it needs and what it finished. It starts when Claude Code starts, can be dragged anywhere, and clicking it brings you to the right Claude Code session, even when several are running.

It replaces the Swift Touch Bar app this repo was forked from (nokzon/touchbar-claude). The mascot design and its animations carry over.

## Decisions

| Decision | Choice |
|---|---|
| Platforms | Windows and macOS. Windows is fully tested; macOS code paths are written but cannot be tested on the dev machine. |
| Framework | Electron |
| Language | TypeScript |
| Hook | One Node.js script, compiled from TypeScript |
| Tests | Vitest |
| Several sessions | One pet shows the most urgent session; a session list lets you pick any other |
| Hosts | Windows Terminal, VS Code / Cursor terminal, Claude desktop app, plain PowerShell / cmd window (and Terminal / iTerm on macOS) |
| Summaries | AI-written, with `claude -p --model haiku` |
| Install | `npm run setup` builds from source and registers the hooks; packaged installers later |
| Old Swift app | Removed |

## Architecture

The hook and the pet share state through files (approach A of three considered).

- **A. Session files (chosen):** the hook writes one JSON file per session; the pet watches the folder. Survives pet restarts and crashes, because the pet catches up from the files when it starts.
- B. Hook sends each update to the running pet over a local socket. Instant, but updates are lost while the pet is not running.
- C. No hooks: the pet reads Claude's transcripts directly. Cannot reliably see permission requests.

```
Claude Code ──hook events──▶ hook (Node) ──writes──▶ ~/.claude/claude-pet/sessions/<session_id>.json
                                                              │ watched
                                                              ▼
                                                   pet (Electron main) ──IPC──▶ pet window (renderer, canvas)
```

### Repo layout

- `src/shared` — types, constants and pure logic used by both the hook and the app (state transitions, most urgent session, status line text). Unit-tested.
- `src/hook` — the Claude Code hook.
- `src/main` — Electron main process: window, file watching, jump, summaries, menu, settings.
- `src/renderer` — the pet window: canvas mascot (ported from `Sources/Mascot.swift`) and status line.
- `scripts/setup` — install and uninstall.

## Components

### 1. Hook (`src/hook`)

Registered in `~/.claude/settings.json`:

| Claude Code event | State written |
|---|---|
| `SessionStart` | Ready. Also launches the pet if it is not running. |
| `UserPromptSubmit`, `PreToolUse`, `PostToolUse` | Working |
| `Notification` (permission or input request) | Needs you |
| `Stop` | Done |
| `SessionEnd` | Deletes the session file |

Each session file holds: `sessionId`, `state`, `since` (when this state started), `workStart` (when the current task started), `updated`, `tool` and a short `detail` (for example the edited file name or the command), `request` (the Notification message, for Needs you), `cwd`, `project`, `branch`, `transcriptPath`, and `pidChain` (the hook's ancestor process ids, found once per session).

Rules:
- Prints nothing to stdout; always exits 0; never waits on the network.
- Writes atomically (write a temp file, then rename).
- Skips everything when the environment variable `CLAUDE_PET_INTERNAL=1` is set, so the pet's own `claude -p` summary calls never become sessions.
- State carry-over matches the original hook: `workStart` is kept while a task moves between Working and Needs you, and reset when a new prompt starts after Done or Ready.

### 2. Pet window (`src/main`, `src/renderer`)

- Transparent, frameless, no taskbar or Dock icon. Always on top at the highest level that stays above full-screen apps, and visible on every virtual desktop / Space.
- Click-through everywhere except the mascot and the status line text.
- Mascot animations as in the original: Ready walks and looks around, Working hammers and builds a wall, Needs you shrugs under a bouncing "?", Done stomps with confetti, then waves a flag.
- Mascot about 60 px tall (2× the Touch Bar size). The status line sits to the right of the mascot, with a subtle text shadow so it stays readable on any background.
- Status line:
  - Ready: "Ready · Waiting for your prompt"
  - Working: spinner verb + current action + time, e.g. "Forging... · Editing main.ts · 2m 14s"
  - Needs you: Claude's request, e.g. "Needs you · Allow Bash: git push?"
  - Done: the AI summary, e.g. "Done · Fixed login bug and added 3 tests"
- Drag anywhere. Position is saved in settings and moved back onto a visible screen if its monitor is gone. The default position is the bottom-right of the primary screen.
- Click: jump to the session shown.
- Hover: a bubble with the full status text, and a "3 sessions" badge when more than one session is running.
- Right-click menu: every session (project · branch · state; click to jump), "AI summaries" on/off, "Hide for 1 hour", "Quit".
- Single instance: a second launch does nothing but bring the existing pet forward.
- When no sessions remain, the pet stays in Ready. It closes only from the menu.

### 3. Most urgent session (`src/shared`)

Priority: Needs you > Done > Working > Ready. Ties go to the most recently updated session. A Done session counts as Ready once you have jumped to it, or 10 minutes after it finished. Sessions whose file has not been updated in 24 hours, or whose recorded host process no longer exists, are dropped.

### 4. Jump

- **Windows:** walk the session's `pidChain` from the hook upwards; take the first process that owns a visible top-level window and bring that window to the front (restore it if minimised). Win32 calls go through `koffi` (FFI, no native build). Plain PowerShell / cmd windows get the exact window. Windows Terminal, VS Code / Cursor and the Claude desktop app get the right app window, not the exact tab or terminal pane.
- **macOS:** activate the first ancestor process that is a regular app, through `osascript` by process id. Untested on the dev machine.

### 5. AI summaries

When a session reaches Done, the pet runs `claude -p --model haiku` in the background with `CLAUDE_PET_INTERNAL=1`. The input is a reduced last turn from the transcript: the user's prompt, the names of the tools used, and Claude's final reply, capped at about 8,000 characters. The instruction asks for one line of 12 words or less describing what was done.

- Until the summary arrives, the status line shows the first line of Claude's final reply.
- If `claude` is missing, fails or takes more than 30 seconds, that first line stays.
- One summary per finished task; results are cached in the session file.
- Summaries use the user's Claude subscription. They can be turned off from the menu.

### 6. Install (`npm run setup`)

- Builds the app and the hook.
- Copies the hook to `~/.claude/claude-pet/hook.js`.
- Backs up `~/.claude/settings.json`, then adds the pet's hook entries, leaving every other hook untouched. Running setup again does not duplicate entries.
- `npm run setup -- --uninstall` removes the pet's hook entries and its files.
- The hook's `SessionStart` launch uses the built app path recorded by setup.

### 7. Repo changes

- Remove `Sources/`, `build.sh`, `install.sh`, `hooks/`.
- Rewrite `README.md` for Claude Pet.
- Keep `LICENSE` (MIT) and credit nokzon/touchbar-claude in the README.

## Scope

In v1: everything above.

Out of v1:
- Selecting the exact Windows Terminal tab or VS Code terminal (needs a VS Code extension).
- Packaged installers (.exe, .dmg) and code signing.
- Auto-update.
- The hold-for-details view (model, context used, usage limits).
- Sounds.
- More than one pet on screen.

## Testing

- Vitest unit tests for `src/shared`: state transitions and `workStart` carry-over, most urgent session, Done expiry, stale session dropping, status line text and truncation, settings merge in setup (add, re-run, uninstall), state directory constant (the boot assertion).
- Hook tests: feed recorded hook JSON on stdin, check the session file written and that stdout is empty.
- Manual check on Windows: the pet appears on `SessionStart`, stays on top of other apps, drags, click jumps for each host, right-click list, AI summary on Done.

## Risks

- **Windows focus rules:** Windows can refuse `SetForegroundWindow` from a background app. Mitigation: the pet calls it during the click it is handling, and falls back to `AllowSetForegroundWindow` plus a synthetic Alt key press.
- **Hook speed:** Node starts in about 50 ms per event. Mitigation: the hook does no network calls and finds the process chain once per session.
- **macOS untested:** the macOS paths are written blind. They need a check on a Mac before macOS support can be called done.
