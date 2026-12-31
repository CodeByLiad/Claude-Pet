# Claude Pet

A small desktop pet that shows what Claude Code is doing, so you can look away from the terminal and still know when it needs you.

![Claude Pet cycling through its moods](docs/images/demo.gif)

## What it shows

The pet is one small card that floats on top of your windows. The mascot is on the left. On the right you see the project and branch, a title, a line of detail, and two usage bars.

| State | What it looks like | What it means |
|---|---|---|
| Ready | ![Ready](docs/images/ready-dark.png) | Waiting for your prompt. |
| Working | ![Working](docs/images/working-dark.png) | Claude is busy. The text says what it is doing and for how long. |
| Needs you | ![Needs you](docs/images/needs-you-dark.png) | Claude is asking for permission or input. |
| Done | ![Done](docs/images/done-dark.png) | Claude finished. You get a short summary of what it did. |

With several Claude Code sessions running, the pet shows the one that needs you most.

## Features

- **Always on top.** The card floats above your other windows and stays out of the taskbar.
- **Drag it anywhere.** The pet is kept inside your screen, and it remembers where you left it.
- **Click to jump.** Click the card to bring the right window to the front: Windows Terminal, VS Code or Cursor, the Claude desktop app, or a PowerShell or cmd window.
- **Hover for the full text.** Hovering shows a bubble with the whole message and the project. If more than one session is running, a badge shows how many.

  ![Hover bubble with a session badge](docs/images/hover.png)

- **Right-click menu.** It lists every session with its state (click one to jump to it), and lets you turn AI summaries on or off, switch the theme, hide the pet for an hour, or quit.

  | Dark | Light |
  |---|---|
  | ![Menu, dark](docs/images/menu-dark.png) | ![Menu, light](docs/images/menu-light.png) |

- **Light and dark theme.** Pick one from the menu.

  | Working | Done |
  |---|---|
  | ![Working, light](docs/images/working-light.png) | ![Done, light](docs/images/done-light.png) |

- **AI summaries.** When Claude finishes, the pet shows a one-line summary of what it did. Until it arrives (or if you turn summaries off), you see the first line of Claude's reply.
- **Usage bars.** Two bars show how much of your 5-hour and weekly limits is left, with the time until each resets. A bar turns red when less than 15% is left.

  ![Low weekly usage shown in red](docs/images/low-usage.png)

### How the usage bars work

Claude Code gives usage numbers to your status line. Claude Pet wraps your status line: it saves what you had before, reads the numbers, and then runs your original status line and passes its output through unchanged. Your status line looks the same as before.

The numbers appear after the first reply Claude gives you. Until then the bars show a dash.

## Requirements

- Node.js 22.12 or later
- Claude Code
- Windows 10 or 11. The macOS code is written but untested.

## Install

```bash
git clone https://github.com/CodeByLiad/Claude-Pet.git
cd Claude-Pet
npm install
npm run setup
```

Electron 45 does not download its binary during `npm install`. If setup says the Electron binary is missing, run `npx install-electron --no`, then run `npm run setup` again.

Setup builds the app and copies the hook and status line scripts to `~/.claude/claude-pet/`. It changes `~/.claude/settings.json` in two ways:

- It adds 7 hooks (SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, Notification, Stop, SessionEnd). Your other hooks are left alone.
- It replaces your `statusLine` with the Claude Pet wrapper, which keeps running your original one.

It makes a backup of your settings first.

The pet opens by itself the next time you start Claude Code. To open it now, run `npm start`.

## If the pet disappears

- **Check your other monitors.** The pet stays where you last dragged it.
- **Check the menu's "Hide" option.** A hidden pet comes back after an hour. To show it now, run `npm start`.
- **Closed?** It starts again with your next Claude Code session, also after a restart of your PC.
- **Covered by another window?** On Windows it lifts itself back to the front within about 2 seconds.

`~/.claude/claude-pet/pet.log` records when the pet started, quit, was covered or stopped drawing. It holds no session content.

## Uninstall

```bash
npm run setup -- --uninstall
```

This removes the hooks, restores your original status line, and deletes `~/.claude/claude-pet` (the pet's saved position, settings, summaries and usage data).

## How it works

```
Claude Code hooks --> session files --> the pet window
Claude Code status line --> wrapper --> usage.json --> the usage bars
```

- Claude Code runs a small hook script on each event. The hook writes one JSON file per session (state, current tool, project, branch, and the window it runs in).
- The pet watches those files and shows the most urgent session.
- The status line wrapper receives Claude Code's usage data, saves it to `usage.json`, and then runs your original status line.
- When Claude finishes, the pet reads the last turn from the session transcript and asks for a short summary.

## Privacy

- AI summaries go through your own Claude login. When a task finishes, the pet sends the last turn (your prompt, the tool names and Claude's final reply, capped at about 8,000 characters) to `claude -p --model haiku` with tools disabled, so it can only write text. This uses a small amount of your plan's usage. Turn it off from the right-click menu.
- Everything else stays on your computer, in `~/.claude/claude-pet`. Session files are deleted after 7 days without activity.

## Development

```bash
npm test          # unit tests (Vitest)
npm run typecheck # TypeScript
npm start         # build and run the pet
npm run shots     # rebuild the screenshots and GIF in docs/images
```

`npm run shots` opens hidden windows, feeds the real pet and menu pages demo data, and saves the images. It uses its own temporary profile, so it does not touch a running pet or your Claude settings.

## Known limitations

- Jumping brings the right window to the front, but it can't pick the exact tab or terminal pane yet.
- macOS is written but untested.

## Credits

Claude Pet is a fork of [touchbar-claude](https://github.com/nokzon/touchbar-claude) by nokzon (Janelle Tan). The mascot design and its animations come from that project.

## License

[MIT](LICENSE). Copyright (c) 2026 Janelle Tan and CodeByLiad.
