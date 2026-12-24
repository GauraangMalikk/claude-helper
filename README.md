# Helper for the Claude desktop app

A side panel that keeps your work in one place while you chat with Claude. Type `/yo` in any chat to open it.

![Helper panel with example data: tasks to check, written and unfinished, coming up, needs you with open questions, working, and the strip down the right edge; beside it, the strip next to a browser and an open task](assets/helper.png)

- **Needs you**: chats with questions you haven't answered, or waiting for your OK. Each open question is listed, and stays until you answer or tick it off.
- **Working**: chats still running, including ones with only a background task left, with a Handoff button.
- **The strip**: a narrow column on the panel's right edge that stays visible beside a browser. It shows what's ready to read, working and waiting on you, plus your task count and Claude limits.
- **Tasks**: unfinished work and "remind me to…" lines from your Claude, Codex, Antigravity and ChatGPT chats, plus your own. A task you add finds the chat it belongs to. Send one, or all of them at once; each chat does its tasks one after the other. Nothing is sent until you press a button.
- **To check**: tasks an AI has finished, waiting for you to confirm, so none is sent twice.
- **Links**: your GitHub Pages, Hugging Face Spaces, Claude artifacts and local dev servers from the last month.
- **Coming up**: deadlines from course outlines on your Desktop.
- **From Plaud**: action items from your Plaud recordings, one click to make them tasks (if you use Plaud).
- **Usage**: your Claude limits, and a one-click switch to Codex or Antigravity when you're close.
- **Recent files**: the documents you, Claude or Codex worked on lately.
- **Done**: everything you ticked off, at the bottom, so nothing is lost.

The panel itself uses no AI. Only what you send to a chat uses your credits.

## Install

In a terminal:

```bash
claude plugin marketplace add GauraangMalikk/claude-helper
claude plugin install helper@claude-helper
```

Then quit the Claude app completely (Cmd+Q), reopen it, and type `/yo` in a chat.

## What it needs

- A Mac, with the Claude desktop app
- Python 3 (`python3` in Terminal)
- Optional, for tasks from ChatGPT: Xcode's command line tools (`xcode-select --install`) and Accessibility access for Claude
- Optional: the [GitHub CLI](https://cli.github.com) signed in, for your GitHub Pages links; Codex or Antigravity, for their buttons

## Your data

The panel reads your chat logs on this Mac and keeps what it finds in `~/.claude/helper-data`. It sends your chats nowhere; a task or reply goes to a chat only when you press its button. Common passwords and keys are removed from chat text before it is saved, but don't rely on that to catch every one.

ChatGPT's saved chats are encrypted, so while its app is open, Helper reads the messages you typed off its window every 2 minutes, the way a screen reader does. Without Accessibility access for Claude, that part does nothing.

To pick your accounts yourself instead of having them found, create `~/.claude/helper-data/links-config.json`:

```json
{ "github": "your-github-name", "huggingface": "your-hf-name" }
```

## License

MIT
