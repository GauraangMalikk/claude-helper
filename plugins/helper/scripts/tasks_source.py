"""Prints what you typed in your recent Claude, Codex and Antigravity chats, as JSON, for the task list.

Only your own messages are read (not the AI's replies, not tool output), from
chats active in the past DAYS days. Each row:
  {key, source: "claude"|"codex"|"antigravity", title, project, url, at (ISO, UTC), sig, said: [{at, text}]}
"said" holds the last few things you typed, newest last; "sig" changes when they do.

Usage: tasks_source.py <data folder> [days] [--antigravity] [--claim]. With --claim only one reader runs at a
time: it prints "busy" while another holds data/tasks.lock (younger than 15 minutes), and the
caller removes the lock when done. The data folder keeps tasks-cache.json (where
each chat log was read up to, so only new lines are read next time) and links-config.json
("ignore_chats": [session ids] for chats that shouldn't count).
"""
import glob
import hashlib
import json
import math
import os
import re
import sqlite3
import sys
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import unquote, urlparse

HOME = os.path.expanduser("~")
ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
DATA = ARGS[0] if ARGS else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
DAYS = int(ARGS[1]) if len(ARGS) > 1 else 21
# The Antigravity app's chats (Antigravity IDE keeps its own elsewhere).
ANTIGRAVITY = f"{HOME}/.gemini/antigravity"
LOCK = os.path.join(DATA, "tasks.lock")
LOCK_S = 15 * 60
CACHE = os.path.join(DATA, "tasks-cache.json")
CONFIG = os.path.join(DATA, "links-config.json")
NOW = datetime.now(timezone.utc)
SINCE = NOW - timedelta(days=DAYS)
SCRATCH = "/Library/Application Support/Claude/scratch-workspaces/"
# What is kept per chat, and how much of each message.
KEEP = 10
CHARS = 700
# --words: prints what you typed for each task, whole and with its line breaks. No AI.
WORDS = "--words" in sys.argv
# --switch=<session id>: prints {text, folder} to carry a Claude chat on in another app. No AI, so
# it works with no credits left. --codex-used: prints how much of Codex's limit is used, or null.
SWITCH = next((a[9:] for a in sys.argv if a.startswith("--switch=")), "")
WORDS = WORDS or bool(SWITCH)
WORDS_CHARS = 6000


def load(path, default):
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return default


def iso(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def project_of(cwd):
    if not cwd or SCRATCH in cwd or "/.codex/" in cwd:
        return "No folder"
    return os.path.basename(cwd.rstrip("/")) or "No folder"


def clean(text):
    """Your words only: no pasted tags, attachments or app notes."""
    text = re.sub(r"<(system-reminder|pasted_content[^>]*|command-[a-z-]+|local-command-[a-z-]+|ide_[a-z_]+)>.*?</\1[^>]*>", " ", text, flags=re.S)
    text = re.sub(r"<pasted_content[^>]*>.*", " ", text, flags=re.S)
    if WORDS:
        text = re.sub(r"[ \t\r\f\v]+", " ", text)
        return re.sub(r" ?\n ?(?:\n ?)+", "\n\n", text).strip()[:WORDS_CHARS]
    text = re.sub(r"\s+", " ", text).strip()
    return text[:CHARS]


def worth(text):
    if not text or text.startswith(("<", "Caveat:", "[Request interrupted", "This session is being continued")):
        return False
    return len(text) > 2


if "--claim" in sys.argv:
    os.makedirs(DATA, exist_ok=True)
    try:
        if time.time() - os.path.getmtime(LOCK) > LOCK_S:
            os.remove(LOCK)  # left by a reader that never finished
    except OSError:
        pass
    try:
        os.close(os.open(LOCK, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
    except FileExistsError:
        json.dump("busy", sys.stdout)
        sys.exit(0)

config = load(CONFIG, {})
IGNORE = set(config.get("ignore_chats", []))
cache = load(CACHE, {})
if cache.get("_v") != 2:
    cache = {"_v": 2}
fresh = {"_v": 2}


def read_new(path, entry, pick):
    """Reads a log from where it was left, so a long chat is read once."""
    st = os.stat(path)
    start = entry.get("offset", 0) if entry and entry.get("ino") == st.st_ino and st.st_size >= entry.get("offset", 0) else 0
    said = list(entry.get("said", [])) if start else []
    with open(path, "rb") as f:
        f.seek(start)
        data = f.read()
    # Stop at the last whole line; the rest is read next time.
    end = data.rfind(b"\n") + 1
    for line in data[:end].splitlines():
        got = pick(line)
        if got:
            said.append(got)
    said = said[-KEEP:]
    return {"ino": st.st_ino, "offset": start + end, "said": said}


# ---- Claude chats ------------------------------------------------------------

records = {}  # CLI session id -> the app's record of the chat
for rec_path in glob.glob(f"{HOME}/Library/Application Support/Claude/claude-code-sessions/*/*/local_*.json"):
    rec = load(rec_path, {})
    # A chat moves to a new log when it is compacted or rewound; all of them are this chat.
    for cli in {rec.get("cliSessionId"), rec.get("lastAssistantCliSessionId"), *(rec.get("priorCliSessionIds") or [])}:
        if isinstance(cli, str) and cli:
            records[cli] = rec


def pick_claude(line):
    if b'"type":"user"' not in line or b'"tool_use_id"' in line:
        return None
    try:
        o = json.loads(line)
    except ValueError:
        return None
    if o.get("type") != "user" or o.get("isSidechain") or o.get("isMeta") or o.get("userType") not in (None, "external"):
        return None
    content = (o.get("message") or {}).get("content")
    if isinstance(content, list):
        content = " ".join(c.get("text", "") for c in content if isinstance(c, dict) and c.get("type") == "text")
    if not isinstance(content, str):
        return None
    text = clean(content)
    return {"at": o.get("timestamp", ""), "text": text} if worth(text) else None


def pick_codex(line):
    if b'"role":"user"' not in line:
        return None
    try:
        o = json.loads(line)
    except ValueError:
        return None
    p = o.get("payload") or {}
    if o.get("type") != "response_item" or p.get("type") != "message" or p.get("role") != "user":
        return None
    text = clean(" ".join(c.get("text", "") for c in p.get("content") or [] if isinstance(c, dict) and c.get("type") == "input_text"))
    if text.startswith(("# AGENTS.md", "# Context from my IDE")):
        return None
    return {"at": o.get("timestamp", ""), "text": text} if worth(text) else None


def pick_antigravity(line):
    if b'"USER_INPUT"' not in line:
        return None
    try:
        o = json.loads(line)
    except ValueError:
        return None
    if o.get("type") != "USER_INPUT" or o.get("source") != "USER_EXPLICIT" or not isinstance(o.get("content"), str):
        return None
    # What you typed sits in USER_REQUEST; the app adds the time, open tabs and settings after it.
    asked = re.search(r"<USER_REQUEST>(.*?)</USER_REQUEST>", o["content"], re.S)
    text = clean(asked.group(1)) if asked else ""
    return {"at": o.get("created_at", ""), "text": text} if worth(text) else None


def antigravity_log(chat):
    return f"{ANTIGRAVITY}/brain/{chat}/.system_generated/logs/transcript.jsonl"


# ---- --words: your own words behind each task ----------------------------------

FILLER = {"the", "and", "for", "with", "into", "from", "that", "this", "your", "our", "all", "new", "its", "about"}


def topic(text):
    words = (w for w in re.split(r"[^a-z0-9]+", text.lower()) if len(w) > 2 and w not in FILLER)
    return {re.sub(r"(ing|ed|es|s)$", "", w) if len(w) > 4 else w for w in words}


def log_of(key):
    """The log file of a chat, from its key (claude:<id>, codex:<id> or antigravity:<id>)."""
    source, _, chat = key.partition(":")
    if not re.fullmatch(r"[0-9a-fA-F-]{8,}", chat):
        return None
    if source == "antigravity":
        return antigravity_log(chat)
    if source == "claude":
        return next(iter(glob.glob(f"{HOME}/.claude/projects/*/{chat}.jsonl")), None)
    for db in sorted(glob.glob(f"{HOME}/.codex/state_*.sqlite"), key=lambda p: int(re.search(r"_(\d+)\.sqlite$", p).group(1)), reverse=True):
        try:
            con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
            row = con.execute("select rollout_path from threads where id = ?", (chat,)).fetchone()
            con.close()
        except sqlite3.Error:
            continue
        if row and row[0]:
            return row[0]
    return None


def words_for(title, said, at):
    """The message a task came from: the one typed at that time, else the one sharing most words with its title."""
    exact = next((m for m in said if at and m["at"] == at), None)
    if exact:
        return exact
    wanted = topic(title)
    best, score = None, 0
    for m in said:  # oldest first, so of two equals the newer one wins
        said_words = topic(m["text"])
        shared = len(wanted & said_words)
        # One shared word in a long title says little; a long paste shares words by chance.
        if shared < min(2, len(wanted)):
            continue
        fit = shared / max(1.6, math.log2(len(said_words) / 8 + 1))
        if fit >= score:
            best, score = m, fit
    return best


PICKS = {"claude": pick_claude, "codex": pick_codex, "antigravity": pick_antigravity}



def carry_on(chat):
    said, reply, before, changed = [], "", "", []
    try:
        with open(log_of(f"claude:{chat}") or "", "rb") as f:
            for line in f:
                mine = pick_claude(line)
                if mine and mine["text"] != "Tool loaded.":  # the app's own line
                    said.append(mine["text"])
                    # What the newest message answers: "3 is good" says nothing without the list.
                    before, reply = reply or before, ""
                if b'"type":"assistant"' not in line:
                    continue
                try:
                    o = json.loads(line)
                except ValueError:
                    continue
                if o.get("type") != "assistant" or o.get("isSidechain"):
                    continue
                for c in (o.get("message") or {}).get("content") or []:
                    if c.get("type") == "text" and len(c.get("text", "")) > 40:
                        reply = c["text"].strip()
                    path = (c.get("input") or {}).get("file_path") if c.get("name") in ("Edit", "Write") else None
                    if path:
                        changed = [x for x in changed if x != path] + [path]
    except OSError:
        pass
    if not said:
        return {"text": "", "folder": ""}
    rec = records.get(chat) or {}
    folder = rec.get("cwd") or rec.get("originCwd") or ""
    if SCRATCH in folder:
        folder = ""
    # HANDOFF.md of the project, or of where the last changed files are.
    spots = [folder] if folder else []
    for path in reversed(changed[-5:]):
        up = os.path.dirname(path)
        for _ in range(3):
            spots.append(up)
            up = os.path.dirname(up)
    noted = next((d for d in spots if d not in ("", "/", HOME) and os.path.isfile(os.path.join(d, "HANDOFF.md"))), "")
    folder = folder or noted

    def short(text, room):
        return text if len(text) <= room else text[:room].rstrip() + "…"

    parts = [f"Carry on with this work. It comes from a Claude chat called \"{rec.get('title') or 'Untitled'}\" that is running out of credits."]
    if folder:
        parts.append(f"Folder: {folder}")
    if noted:
        when = datetime.fromtimestamp(os.path.getmtime(os.path.join(noted, "HANDOFF.md"))).strftime("%b %-d, %H:%M")
        parts.append(f"Read {os.path.join(noted, 'HANDOFF.md')} first (last updated {when}).")
    parts.append("What I asked for, newest last:\n" + "\n".join("- " + short(re.sub(r"\s+", " ", t), 600) for t in said[-4:]))
    if before:
        parts.append("Claude's answer just before my last message:\n" + short(before, 2500))
    if reply:
        parts.append("Claude's latest message since then:\n" + short(reply, 2500))
    if changed:
        parts.append("Files it changed last:\n" + "\n".join("- " + c for c in changed[-8:]))
    parts.append("Look at the current files first (git status and git diff if it is a repo), since the last step may be half done. Then tell me the next step in one line and carry on.")
    return {"text": "\n\n".join(parts), "folder": folder}


def codex_used():
    """Percent used of Codex's fullest limit, as its newest chat logged it. None when that chat
    logged no limit that still runs: an older reading would be a guess."""
    for db in sorted(glob.glob(f"{HOME}/.codex/state_*.sqlite"), key=lambda p: int(re.search(r"_(\d+)\.sqlite$", p).group(1)), reverse=True)[:1]:
        try:
            con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
            row = con.execute("select rollout_path from threads order by updated_at desc limit 1").fetchone()
            con.close()
            with open(row[0], "rb") as f:
                last = next((x for x in reversed(f.readlines()) if b'"rate_limits":{' in x), None)
            limits = (json.loads(last).get("payload") or {}).get("rate_limits") or {}
        except (sqlite3.Error, OSError, ValueError, TypeError):
            return None
        live = [w["used_percent"] for w in (limits.get("primary"), limits.get("secondary")) if w and "used_percent" in w and (w.get("resets_at") or 0) > time.time()]
        return round(max(live)) if live else None
    return None


if SWITCH:
    json.dump(carry_on(SWITCH), sys.stdout)
    sys.exit(0)
if "--codex-used" in sys.argv:
    json.dump(codex_used(), sys.stdout)
    sys.exit(0)

if WORDS:
    logs, found = {}, {}
    for task in load(os.path.join(DATA, "tasks.json"), {}).get("tasks", []):
        if task.get("source") not in PICKS or "words" in task:
            continue
        key = ":".join(task.get("id", "").split(":")[:2])
        if key not in logs:
            pick = PICKS.get(key.split(":")[0], pick_codex)
            try:
                with open(log_of(key) or "", "rb") as f:
                    logs[key] = [m for m in map(pick, f) if m]
            except OSError:
                logs[key] = []
        # Only what was typed by the time the task was listed.
        said = [m for m in logs[key] if not task.get("at") or m["at"][:19] <= task["at"][:19]]
        hit = words_for(task.get("title", ""), said, task.get("saidAt"))
        found[task["id"]] = {"words": hit["text"] if hit else "", "saidAt": hit["at"] if hit else ""}
    json.dump(found, sys.stdout)
    sys.exit(0)


rows = []
for path in glob.glob(f"{HOME}/.claude/projects/*/*.jsonl"):
    cli = os.path.basename(path)[:-6]
    if cli in IGNORE:
        continue
    try:
        st = os.stat(path)
    except OSError:
        continue
    if datetime.fromtimestamp(st.st_mtime, timezone.utc) < SINCE:
        continue
    key = f"claude:{cli}"
    entry = cache.get(key)
    if not (entry and entry.get("size") == st.st_size and entry.get("mtime") == st.st_mtime_ns):
        try:
            entry = {**read_new(path, entry, pick_claude), "size": st.st_size, "mtime": st.st_mtime_ns}
        except OSError:
            continue
    fresh[key] = entry
    rec = records.get(cli)
    if rec and IGNORE & {rec.get("cliSessionId"), rec.get("lastAssistantCliSessionId"), *(rec.get("priorCliSessionIds") or [])}:
        continue
    if not rec or rec.get("isArchived"):
        continue  # not a chat in the app (a background helper), or one you cleared
    said = [s for s in entry["said"] if s["at"] >= iso(SINCE)]
    if not said:
        continue
    rows.append({
        "key": key,
        "source": "claude",
        "title": rec.get("title") or "Untitled",
        "project": project_of(rec.get("cwd") or rec.get("originCwd") or ""),
        "url": f"claude://claude.ai/epitaxy/{rec['sessionId']}",
        "at": said[-1]["at"],
        "said": said,
    })

# ---- Codex chats -------------------------------------------------------------

dbs = sorted(glob.glob(f"{HOME}/.codex/state_*.sqlite"), key=lambda p: int(re.search(r"_(\d+)\.sqlite$", p).group(1)))
if dbs:
    try:
        con = sqlite3.connect(f"file:{dbs[-1]}?mode=ro", uri=True)
        con.row_factory = sqlite3.Row
        threads = con.execute(
            """
            select id, coalesce(nullif(name, ''), title) as title, cwd, rollout_path, archived
            from threads
            where source not like '%subagent%'
              and coalesce(thread_source, 'user') in ('user', 'chatgpt_handoff')
              and coalesce(nullif(recency_at_ms, 0), updated_at_ms, updated_at * 1000) >= ?
            """,
            (int(SINCE.timestamp() * 1000),),
        ).fetchall()
        con.close()
    except sqlite3.Error:
        threads = []
    for t in threads:
        path = t["rollout_path"] or ""
        try:
            st = os.stat(path)
        except OSError:
            continue
        key = f"codex:{t['id']}"
        entry = cache.get(key)
        if not (entry and entry.get("size") == st.st_size and entry.get("mtime") == st.st_mtime_ns):
            try:
                entry = {**read_new(path, entry, pick_codex), "size": st.st_size, "mtime": st.st_mtime_ns}
            except OSError:
                continue
        fresh[key] = entry
        said = [s for s in entry["said"] if s["at"] >= iso(SINCE)]
        if not said or t["archived"]:
            continue
        rows.append({
            "key": key,
            "source": "codex",
            "title": t["title"] or "Untitled",
            "project": project_of(t["cwd"] or ""),
            "url": f"codex://threads/{t['id']}",
            "at": said[-1]["at"],
            "said": said,
        })

# ---- Antigravity chats ---------------------------------------------------------

# Only when asked: panels older than v0.19 would read these chats from the start.
chats, archived = [], set()
try:
    if "--antigravity" not in sys.argv:
        raise sqlite3.Error("not asked")
    con = sqlite3.connect(f"file:{ANTIGRAVITY}/conversation_summaries.db?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    # A chat with a parent is a helper Antigravity started by itself.
    chats = con.execute("select conversation_id as id, title, workspace_uris from conversation_summaries where parent_conversation_id = ''").fetchall()
    archived = {r[0] for r in con.execute("select conversation_id from conversations_fts where archived in (1, '1')")}
    con.close()
except sqlite3.Error:
    pass  # not installed, or an older version without the list
for c in chats:
    path = antigravity_log(c["id"])
    try:
        st = os.stat(path)
    except OSError:
        continue
    if c["id"] in archived or datetime.fromtimestamp(st.st_mtime, timezone.utc) < SINCE:
        continue
    key = f"antigravity:{c['id']}"
    entry = cache.get(key)
    if not (entry and entry.get("size") == st.st_size and entry.get("mtime") == st.st_mtime_ns):
        try:
            entry = {**read_new(path, entry, pick_antigravity), "size": st.st_size, "mtime": st.st_mtime_ns}
        except OSError:
            continue
    fresh[key] = entry
    said = [s for s in entry["said"] if s["at"] >= iso(SINCE)]
    if not said:
        continue
    try:
        folders = [unquote(urlparse(u).path) for u in json.loads(c["workspace_uris"] or "[]")]
    except ValueError:
        folders = []
    cwd = folders[0].rstrip("/") if folders else ""
    rows.append({
        "key": key,
        "source": "antigravity",
        "title": c["title"] or "Untitled",
        "project": project_of(cwd),
        "cwd": cwd,
        "url": "",  # its links can't open a chat
        "at": said[-1]["at"],
        "said": said,
    })

os.makedirs(DATA, exist_ok=True)
with open(CACHE, "w") as f:
    json.dump(fresh, f)

for row in rows:
    row["sig"] = hashlib.sha1(json.dumps([row["title"], row["said"]]).encode()).hexdigest()[:12]
rows.sort(key=lambda r: r["at"], reverse=True)
json.dump(rows, sys.stdout)
