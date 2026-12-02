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

You need [Node.js](https://nodejs.org) 22.12 or later and Claude Code.

```bash
git clone https://github.com/CodeByLiad/Claude-Pet.git
cd Claude-Pet
npm install
npm run setup
```

Setup builds the app, copies the hook to `~/.claude/claude-pet/` and adds it to `~/.claude/settings.json`. It backs up your settings first and leaves your other hooks alone.

If setup says the Electron binary is missing, run `npx install-electron --no`, then run `npm run setup` again. Electron 45 does not download its binary during `npm install`.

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
