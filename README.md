# Helper for the Claude desktop app

A side panel that keeps your work in one place while you chat with Claude. Type `/yo` in any chat to open it.

![Helper panel with example data: tasks by project, coming up, needs you, working, From Plaud, links, recent files and Done, plus an open task with Claude, Codex and Antigravity buttons](assets/helper.png)

- **Needs you** and **Working**: chats waiting on your answer, with quick replies and a Handoff button, and chats still running.
- **Tasks**: picked up from what you typed in your Claude, Codex and Antigravity chats, plus your own. Add a list or notes to a task, then send it to Claude, Codex or Antigravity in one click.
- **Links**: your GitHub Pages, Hugging Face Spaces, Claude artifacts and local dev servers from the last month.
- **Coming up**: deadlines from course outlines on your Desktop.
- **From Plaud**: action items from your Plaud recordings, one click to make them tasks (if you use Plaud).
- **Usage**: your Claude limits, and a one-click switch to Codex or Antigravity when you're close.
- **Recent files**: the documents you opened lately.
- **Done**: everything you ticked off, at the bottom, so nothing is lost.

Opening a task or switching apps uses no AI. Reading tasks from your chats uses a small Claude Haiku call per project.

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
- Optional: the [GitHub CLI](https://cli.github.com) signed in, for your GitHub Pages links; Codex or Antigravity, for their buttons

## Your data

Everything stays on your Mac, in `~/.claude/helper-data`. Nothing is sent anywhere except the Haiku calls that read your chats for tasks.

To pick your accounts yourself instead of having them found, create `~/.claude/helper-data/links-config.json`:

```json
{ "github": "your-github-name", "huggingface": "your-hf-name" }
```

## License

MIT
