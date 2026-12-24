"""Prints your recent Codex chats as JSON, newest first.

Reads Codex's own chat list (~/.codex/state_5.sqlite, read-only) and the end of each chat's
log to tell whether it is still working, finished, or ended on a question for you.
Each row: {id, title, project, cwd, at (ISO, UTC), state: running|asks|done, last, url}.
Usage: codex_chats.py [days]   (default 7)
"""
import glob
import json
import os
import re
import sqlite3
import sys
from datetime import datetime, timedelta, timezone

HOME = os.path.expanduser("~")
DAYS = int(sys.argv[1]) if len(sys.argv) > 1 else 7
NOW = datetime.now(timezone.utc)
SINCE_MS = int((NOW - timedelta(days=DAYS)).timestamp() * 1000)
# A turn that started but never finished counts as running only this long.
RUNNING_MS = 30 * 60 * 1000
TAIL = 3_000_000
EVENT = re.compile(rb'"type":"(task_started|task_complete|agent_message)"')


def newest_db():
    found = sorted(glob.glob(f"{HOME}/.codex/state_*.sqlite"), key=lambda p: int(re.search(r"_(\d+)\.sqlite$", p).group(1)))
    return found[-1] if found else None


def tail_state(path):
    """(state, last message) from the end of a chat log."""
    try:
        with open(path, "rb") as f:
            f.seek(0, 2)
            size = f.tell()
            f.seek(max(0, size - TAIL))
            data = f.read()
    except OSError:
        return "done", ""
    started = finished = 0
    last = ""
    for line in data.splitlines():
        if not EVENT.search(line):
            continue
        try:
            d = json.loads(line)
        except ValueError:
            continue
        p = d.get("payload") or {}
        ts = d.get("timestamp", "")
        kind = p.get("type")
        if kind == "task_started":
            started = ts
        elif kind == "task_complete":
            finished = ts
            if p.get("last_agent_message"):
                last = p["last_agent_message"]
        elif kind == "agent_message" and p.get("message"):
            last = p["message"]
    if started and (not finished or started > finished):
        return "running", last
    return "done", last


def ask_of(message):
    lines = [l.strip(" *_`#>-•\t") for l in message.strip().splitlines()]
    lines = [l for l in lines if l and not l.startswith("http")]
    question = next((l for l in reversed(lines[-6:]) if l.endswith("?")), "")
    return question


db = newest_db()
rows = []
if db:
    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    query = """
        select id, coalesce(nullif(name, ''), title) as title, cwd, rollout_path,
               coalesce(nullif(recency_at_ms, 0), updated_at_ms, updated_at * 1000) as at_ms
        from threads
        where archived = 0
          and source not like '%subagent%'
          and coalesce(thread_source, 'user') in ('user', 'chatgpt_handoff')
          and coalesce(nullif(recency_at_ms, 0), updated_at_ms, updated_at * 1000) >= ?
        order by at_ms desc
        limit 25
    """
    for r in con.execute(query, (SINCE_MS,)):
        state, last = tail_state(r["rollout_path"])
        if state == "running" and NOW.timestamp() * 1000 - r["at_ms"] > RUNNING_MS:
            state = "done"
        ask = ask_of(last) if state == "done" else ""
        cwd = r["cwd"] or ""
        # Codex makes a folder like Documents/Codex/2026-12-21/i-want for a chat without a project.
        own = "/.codex/" in cwd or re.search(r"/Documents/Codex/\d{4}-\d\d-\d\d(/|$)", cwd)
        project = os.path.basename(cwd.rstrip("/")) if cwd and not own else "No folder"
        rows.append({
            "id": r["id"],
            "title": r["title"] or "Untitled",
            "project": project,
            "cwd": cwd,
            "at": datetime.fromtimestamp(r["at_ms"] / 1000, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "state": "asks" if ask else state,
            "last": ask or "",
            "url": f"codex://threads/{r['id']}",
        })
    con.close()
json.dump(rows, sys.stdout)
