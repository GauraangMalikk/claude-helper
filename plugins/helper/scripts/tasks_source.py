"""Prints what you typed in your recent Claude, Codex, Antigravity and ChatGPT chats, as JSON, for the task list.

Only your own messages are read (not the AI's replies, not tool output), from
chats active in the past DAYS days. Each row:
  {key, source: "claude"|"codex"|"antigravity"|"chatgpt", title, project, url, at (ISO, UTC), sig, said: [{at, text}]}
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
os.makedirs(DATA, exist_ok=True)
DAYS = int(ARGS[1]) if len(ARGS) > 1 else 21
# The Antigravity app's chats (Antigravity IDE keeps its own elsewhere).
ANTIGRAVITY = f"{HOME}/.gemini/antigravity"
# ChatGPT chats, as chatgpt_chats.py read them off the screen.
CHATGPT = os.path.join(DATA, "chatgpt-chats.json")
LOCK = os.path.join(DATA, "tasks.lock")
LOCK_S = 15 * 60
CACHE = os.path.join(DATA, "tasks-cache.json")
CONFIG = os.path.join(DATA, "links-config.json")
NOW = datetime.now(timezone.utc)
SINCE = NOW - timedelta(days=DAYS)
SCRATCH = "/Library/Application Support/Claude/scratch-workspaces/"
# What is kept per chat, and how much of each message.
KEEP = 10
CHARS = 4000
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


# Codex makes a folder like Documents/Codex/2026-12-21/i-want for a chat without a project.
CODEX_OWN = re.compile(r"/Documents/Codex/\d{4}-\d\d-\d\d(/|$)")


def project_of(cwd):
    if not cwd or SCRATCH in cwd or "/.codex/" in cwd or CODEX_OWN.search(cwd):
        return "No folder"
    return os.path.basename(cwd.rstrip("/")) or "No folder"


SECRETS = [
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|\Z)", re.S),
    re.compile(r"\bsk-[A-Za-z0-9_\-]{16,}"),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}"),
    re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"\bxox[abposr]-[A-Za-z0-9\-]{10,}"),
    re.compile(r"\bhf_[A-Za-z0-9]{20,}"),
    re.compile(r"\bnpm_[A-Za-z0-9]{20,}"),
    re.compile(r"\b(?:pk|sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(r"\bAIza[0-9A-Za-z_\-]{30,}"),
    re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}"),
    re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/=\-]{12,}"),
]
NAMED = re.compile(
    r"(?i)\b(password|passwd|pwd|passcode|pin|secret|token|api[_ -]?key|access[_ -]?key|client[_ -]?secret)"
    r"(\s*[:=]\s*|\s+is\s+)(\"[^\"\n]+\"|'[^'\n]+'|\S+)"
)
URI_CREDS = re.compile(r"(?i)\b((?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis)://[^:\s/]*:)[^@\s]+(@)")


def redact_secrets(text):
    for rx in SECRETS:
        text = rx.sub("[secret removed]", text)
    text = NAMED.sub(lambda m: m.group(1) + m.group(2) + "[secret removed]", text)
    return URI_CREDS.sub(lambda m: m.group(1) + "[secret removed]" + m.group(2), text)


def clean(text):
    """Your words only: no pasted tags, attachments or app notes."""
    text = re.sub(r"<(system-reminder|pasted_content[^>]*|command-[a-z-]+|local-command-[a-z-]+|ide_[a-z_]+)>.*?</\1[^>]*>", " ", text, flags=re.S)
    text = re.sub(r"<pasted_content[^>]*>.*", " ", text, flags=re.S)
    text = redact_secrets(text)
    if WORDS:
        text = re.sub(r"[ \t\r\f\v]+", " ", text)
        return re.sub(r" ?\n ?(?:\n ?)+", "\n\n", text).strip()[:WORDS_CHARS]
    text = re.sub(r"[ \t\r\f\v]+", " ", text)
    return re.sub(r" ?\n\s*", "\n", text).strip()[:CHARS]


def worth(text):
    if not text or text.startswith(("<", "Caveat:", "[Request interrupted", "This session is being continued", "Something went wrong while you were working")):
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
if cache.get("_v") != 5:
    cache = {"_v": 5}
fresh = {"_v": 5}


# ---- Questions you never answered -------------------------------------------------
#
# A question stays open until a message of yours answers it. Your next message often doesn't: it was
# typed before the question came, or is about something else. Judged by words alone, no AI.

YES_NO = re.compile(r"^\W*(yes|yeah|yep|yup|sure|ok(ay)?|no|nope|not (now|yet)|skip|go ahead|do (it|that|both|all|the whole)|both|all of|please do|correct|right|let'?s|leave it|later|don'?t|stop|sounds good|great|perfect|[1-9]\s*[,.)]|[1-9a-e]\s*$)|\b(yes|sure),? (sure|do|add|please|go)\b", re.I)
# These ask for facts or a choice, so whatever you wrote next was the reply.
OPEN_ASK = re.compile(r"^(which|what|who|when|where|why|how|does|did|do you|is|are|was|were|have|has|tell me|open|can you|could you)\b|\bwhich\b", re.I)
ASK_FILLER = {"the", "and", "for", "with", "this", "that", "your", "you", "now", "should", "want", "again", "same", "way", "one", "yes", "not", "first", "its", "them", "then", "into", "from", "when", "where", "make", "all", "any", "are", "was", "keep", "change", "also", "need", "can", "how", "what", "have", "will", "just", "too", "off", "out", "like", "about", "it's", "something"}


def ask_words(text):
    words = {re.sub(r"(ing|ed|es|s|e)$", "", w) if len(w) > 4 else w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in ASK_FILLER}
    return {w for w in words if len(w) > 2}


def answers(ask, text):
    text = text.strip()
    flat = re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()
    for label in ask["labels"]:
        short = re.sub(r"[^a-z0-9]+", " ", label.lower()).strip()
        if short and (flat == short or flat.startswith(short + " ") or (len(short) > 6 and f" {short} " in f" {flat} ")):
            return True
    if "next" not in ask and (YES_NO.match(text) or OPEN_ASK.search(ask["text"])):
        return True
    wanted, given = ask_words(" ".join([ask["text"], *ask["labels"]])), ask_words(text)
    shared = len(wanted & given)
    return shared >= 3 or (shared >= 2 and shared >= 0.4 * min(len(wanted), len(given)))


def note_ask(source, line, asks, turn):
    """Adds the question a reply ends on. Claude names it when it wraps up; else it is the reply's last line."""
    ask = None
    if source == "claude" and b'wrap_up"' in line and b'"tool_use"' in line:
        try:
            o = json.loads(line)
        except ValueError:
            return asks
        if o.get("isSidechain") or o.get("type") != "assistant":
            return asks
        for c in (o.get("message") or {}).get("content") or []:
            if isinstance(c, dict) and c.get("type") == "tool_use" and str(c.get("name", "")).endswith("ccd_turn__wrap_up"):
                # Named here, or left out as nothing is pending: the closing text is not looked at then.
                turn["wrapped"] = True
                given = c.get("input") or {}
                acts = given.get("actions") if isinstance(given.get("actions"), list) else []
                if isinstance(given.get("ask"), str) and given["ask"].strip():
                    ask = {"at": o.get("timestamp", ""), "text": given["ask"].strip()[:200], "labels": [str(a["label"])[:40] for a in acts if isinstance(a, dict) and a.get("label")][:3]}
    elif not turn.get("wrapped"):
        end = turn_end(source, line)
        text = question(end[2], source == "claude") if end and end[0] == "end" else ""
        if text:
            ask = {"at": end[1], "text": text, "labels": []}
    if not ask:
        return asks
    # Asked again in other words: only the latest counts.
    words = ask_words(ask["text"])
    return [a for a in asks if len(words & ask_words(a["text"])) < 0.6 * max(1, min(len(words), len(ask_words(a["text"]))))] + [ask]


def read_new(path, entry, pick, source):
    """Reads a log from where it was left, so a long chat is read once."""
    st = os.stat(path)
    start = entry.get("offset", 0) if entry and entry.get("ino") == st.st_ino and st.st_size >= entry.get("offset", 0) else 0
    said = list(entry.get("said", [])) if start else []
    asks = list(entry.get("asks", [])) if start else []
    turn = dict(entry.get("turn", {})) if start else {}
    with open(path, "rb") as f:
        f.seek(start)
        data = f.read()
    # Stop at the last whole line; the rest is read next time.
    end = data.rfind(b"\n") + 1
    for line in data[:end].splitlines():
        got = pick(line)
        if got:
            said.append(got)
            asks, turn = [a for a in asks if not answers(a, got["text"])], {}
            for a in asks:
                if not got.get("sent"):
                    a.setdefault("next", got["text"][:200])
        elif source:
            asks = note_ask(source, line, asks, turn)
    # Sent ones are kept apart, so that they don't push out what you typed there.
    keep = [*[m for m in said if not m.get("sent")][-KEEP:], *[m for m in said if m.get("sent")][-KEEP:]]
    said = sorted(keep, key=lambda m: m["at"])
    return {"ino": st.st_ino, "offset": start + end, "said": said, "asks": asks[-KEEP:], "turn": turn}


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


def pick_claude_all(line):
    """What you typed, and messages sent to the chat from another one, which is how the panel's Send arrives."""
    if b'"kind":"peer"' not in line or b'"type":"user"' not in line:
        return pick_claude(line)
    try:
        o = json.loads(line)
    except ValueError:
        return None
    origin = o.get("origin")
    if o.get("type") != "user" or not isinstance(origin, dict) or origin.get("kind") != "peer" or not str(origin.get("from", "")).startswith("local_"):
        return None
    return {"at": o.get("timestamp", ""), "text": str(origin.get("body") or "")[:8000], "sent": True}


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
    # With files attached, Codex lists them first and your words come after this heading.
    text = re.sub(r"^# Files mentioned by the user:.*?## My request[^\n:]*:\s*", "", text, flags=re.S)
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
    chatgpt = load(CHATGPT, {})
    for task in load(os.path.join(DATA, "tasks.json"), {}).get("tasks", []):
        if (task.get("source") not in PICKS and task.get("source") != "chatgpt") or "words" in task:
            continue
        key = ":".join(task.get("id", "").split(":")[:2])
        if key not in logs and task.get("source") == "chatgpt":
            logs[key] = chatgpt.get(key, {}).get("said", [])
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


# ---- Is it finished? Read from the end of each chat's log, no AI ------------------
#
# running: working on it now. asks: it ended on a question for you. stopped: cut off by an error or a
# limit before it finished. done: it finished its answer, or you stopped it yourself.

TAIL = 3_000_000
RUNNING_S = 30 * 60
STATES = os.path.join(DATA, "chat-states.json")
states, new_states = load(STATES, {}), {}
# "Want me to also…?" after finished work is an offer, not something left to do.
OFFER = re.compile(r"^(want me|would you like|do you want|shall i also|if you|anything else|need anything|or )", re.I)
TITLE_STATE = re.compile(r"[–-]\s*(waiting|blocked|ongoing|done|review)\s*$", re.I)


def question(message, with_offers=False):
    lines = [x.strip(" *_`#>-•\t") for x in (message or "").strip().splitlines()]
    lines = [x for x in lines if x and not x.startswith("http")]
    ask = next((x for x in reversed(lines[-4:]) if x.endswith("?")), "")
    ask = re.split(r"(?<=[.!?])\s+", ask)[-1]
    ask = re.sub(r"[*`]+", "", ask).strip()
    return "" if OFFER.match(ask) and not (with_offers and re.match(r"(want me|shall i|do you want me|would you like me)", ask, re.I)) else ask[:200]


def turn_end(source, line):
    """("end"|"stop", time, reply) when this line closes a turn."""
    try:
        if source == "claude":
            if b'"stop_reason":"end_turn"' not in line and b'"isApiErrorMessage":true' not in line and b"[Request interrupted" not in line:
                return None
            o = json.loads(line)
            if o.get("isSidechain"):
                return None
            at = o.get("timestamp", "")
            content = (o.get("message") or {}).get("content")
            if o.get("type") == "user":
                text = content if isinstance(content, str) else " ".join(c.get("text", "") for c in content or [] if isinstance(c, dict))
                return ("end", at, "") if text.strip().startswith("[Request interrupted") else None
            if o.get("type") != "assistant":
                return None
            if o.get("isApiErrorMessage"):
                return "stop", at, ""
            text = " ".join(c.get("text", "") for c in content or [] if isinstance(c, dict) and c.get("type") == "text")
            return ("end", at, text) if text.strip() else None
        if source == "codex":
            if b'"task_complete"' not in line and b'"turn_aborted"' not in line:
                return None
            o = json.loads(line)
            kind = (o.get("payload") or {}).get("type")
            if kind == "task_complete":
                return "end", o.get("timestamp", ""), o["payload"].get("last_agent_message") or ""
            return ("end", o.get("timestamp", ""), "") if kind == "turn_aborted" else None
        if b'"PLANNER_RESPONSE"' not in line:
            return None
        o = json.loads(line)
        if o.get("type") != "PLANNER_RESPONSE" or o.get("tool_calls"):
            return None
        if o.get("status") in ("CANCELED", "ERROR"):
            return "end" if o["status"] == "CANCELED" else "stop", o.get("created_at", ""), ""
        return ("end", o.get("created_at", ""), o["content"]) if o.get("content") and o.get("status") == "DONE" else None
    except (ValueError, TypeError, KeyError):
        return None


def last_turn(key, path, st):
    """The last closed turn in a log: kind, time and question. Kept until the log changes."""
    kept = states.get(key)
    if not (kept and kept.get("size") == st.st_size and kept.get("mtime") == st.st_mtime_ns and kept.get("v") == 3):
        with open(path, "rb") as f:
            f.seek(max(0, st.st_size - TAIL))
            lines = f.read().splitlines()
        got, later = ("", "", ""), False
        for line in reversed(lines):
            got = turn_end(key.split(":")[0], line) or ("", "", "")
            if got[0]:
                break
            # The AI wrote something after the last closed turn: it went on, by itself or on "continue".
            later = later or b'"type":"assistant"' in line or b'"type":"PLANNER_RESPONSE"' in line or b'"task_started"' in line
        kept = {"v": 3, "later": later, "size": st.st_size, "mtime": st.st_mtime_ns, "kind": got[0], "at": got[1], "ask": question(got[2]) if got[0] == "end" else ""}
    new_states[key] = kept
    return kept


def state_of(key, path, st, typed_at, title=""):
    turn = last_turn(key, path, st)
    said = TITLE_STATE.search(title)
    is_closed = bool(said) and said.group(1).lower() in ("done", "review")
    if not turn["at"] or turn["at"][:19] < typed_at[:19]:
        if is_closed and time.time() - st.st_mtime >= RUNNING_S:
            return {"state": "done", "ask": "", "ended": turn["at"]}
        return {"state": "running" if time.time() - st.st_mtime < RUNNING_S else "stopped", "ask": ""}
    if turn["kind"] == "stop":
        is_on = turn["later"] and time.time() - st.st_mtime < RUNNING_S
        return {"state": "running" if is_on else "stopped", "ask": ""}
    # Claude chats say themselves how they stand, at the end of their title.
    if said:
        open_ = said.group(1).lower() in ("waiting", "blocked", "ongoing")
        return {"state": "asks" if open_ else "done", "ask": turn["ask"] if open_ else "", "ended": turn["at"]}
    return {"state": "asks" if turn["ask"] else "done", "ask": turn["ask"], "ended": turn["at"]}


# ---- --sent: which tasks you wrote a Claude chat already has ------------------------
#
# Prints {task id: {chat, title, at, state, ended}}. A task counts as handed over when a message to a chat
# holds its words, however it got there: sent from the panel, typed, passed on by another chat or used to
# start one. state: working, asks, stopped, or finished once a turn after it ended without a question; it
# stays finished whatever that chat does next. No AI.

FINDS = os.path.join(DATA, "task-finds.json")
SENT_CHARS = 40  # of a title, letters and digits only; one shorter than SENT_MIN could be in any message
SENT_MIN = 16


def squash(text):
    return re.sub(r"[^a-z0-9]", "", text.lower())


def message_in(line):
    """A whole message that reached a chat, typed or sent by another one; not a summary of an earlier part."""
    if b'"type":"user"' not in line or b'"tool_use_id"' in line or b'"isCompactSummary":true' in line:
        return None
    try:
        o = json.loads(line)
    except ValueError:
        return None
    is_peer = isinstance(o.get("origin"), dict) and o["origin"].get("kind") == "peer"
    if o.get("type") != "user" or not o.get("timestamp") or o.get("isSidechain") or (o.get("isMeta") and not is_peer):
        return None
    content = (o.get("message") or {}).get("content")
    if isinstance(content, list):
        content = " ".join(c.get("text", "") for c in content if isinstance(c, dict) and c.get("type") == "text")
    return (o["timestamp"], squash(content)) if isinstance(content, str) else None


def wrap_ask(line):
    """What a turn's wrap-up asks you; None when the line isn't one."""
    if b'wrap_up"' not in line or b'"tool_use"' not in line:
        return None
    try:
        for c in (json.loads(line).get("message") or {}).get("content") or []:
            if isinstance(c, dict) and c.get("type") == "tool_use" and str(c.get("name", "")).endswith("ccd_turn__wrap_up"):
                return str((c.get("input") or {}).get("ask") or "")
    except (ValueError, AttributeError):
        pass
    return None


def sent_tasks():
    wanted = {}
    for t in load(os.path.join(DATA, "tasks.json"), {}).get("tasks", []):
        words = squash(t.get("title", ""))[:SENT_CHARS]
        sent = (t.get("goes") or {}).get("sentAt")
        if t.get("source") != "you" or t.get("handoff") or not words or (len(words) < SENT_MIN and not sent):
            continue
        # A "todo:" line is itself a message with the task's words, hence the minute.
        since = datetime.fromtimestamp(sent / 1000 - 60, timezone.utc) if sent else datetime.fromisoformat(t["at"].replace("Z", "+00:00")) + timedelta(minutes=1)
        wanted[t["id"]] = (words, max(iso(since)[:19], str(t.get("notAi", ""))[:19]))
    finds, kept, best = load(FINDS, {}), {}, {}
    for path in glob.glob(f"{HOME}/.claude/projects/*/*.jsonl") if wanted else []:
        cli = os.path.basename(path)[:-6]
        rec = records.get(cli)
        if not rec or cli in IGNORE:
            continue
        try:
            st = os.stat(path)
        except OSError:
            continue
        changed = iso(datetime.fromtimestamp(st.st_mtime, timezone.utc))[:19]
        here = {k: v for k, v in wanted.items() if v[1] <= changed}
        if not here:
            continue
        was = finds.get(cli) or {}
        # Read on from where it was left, unless a task is new here or its words changed.
        same = was.get("ino") == st.st_ino and st.st_size >= was.get("offset", 0) and all(was.get("words", {}).get(k) == v[0] for k, v in here.items())
        start = was.get("offset", 0) if same else 0
        hits = {k: v for k, v in was.get("hits", {}).items() if k in here} if same else {}
        ask = was.get("ask") if same else None
        with open(path, "rb") as f:
            f.seek(start)
            data = f.read()
        end = data.rfind(b"\n") + 1
        for line in data[:end].splitlines():
            got = message_in(line)
            if got:
                ask = None
                for k, (words, since) in here.items():
                    if got[0][:19] >= since and words in got[1]:
                        hits[k] = {"at": got[0], "state": "working"}
                continue
            open_hits = [h for h in hits.values() if h["state"] != "finished"]
            if not open_hits:
                continue
            asked = wrap_ask(line)
            ask = ask if asked is None else asked
            closed = turn_end("claude", line)
            if closed:
                kind, at, text = closed
                # Stopped by a limit, an error or yourself; or it ended, with or without a question for you.
                state = "stopped" if kind == "stop" or not text else "asks" if (question(text) if ask is None else ask) else "finished"
                ask = None
                for h in open_hits:
                    h.update(state=state, ended=at)
            elif b'"type":"assistant"' in line:
                for h in open_hits:
                    h["state"] = "working"
        kept[cli] = {"ino": st.st_ino, "offset": start + end, "words": {k: v[0] for k, v in here.items()}, "hits": hits, "ask": ask}
        for k, h in hits.items():
            if h["at"][:19] < here[k][1]:
                continue
            state = "stopped" if h["state"] == "working" and time.time() - st.st_mtime > RUNNING_S else h["state"]
            if rec.get("isArchived") and state != "finished":
                continue  # you cleared that chat before it got there
            if h["at"] > best.get(k, {"at": ""})["at"]:
                best[k] = {"chat": rec["sessionId"], "title": rec.get("title") or "Untitled", "at": h["at"], "state": state, **({"ended": h["ended"]} if h.get("ended") else {})}
    tmp = f"{FINDS}.{os.getpid()}"
    with open(tmp, "w") as f:
        json.dump(kept, f)
    os.replace(tmp, FINDS)
    return best


# ---- --needs: Claude chats with a question you haven't answered ---------------------
#
# Prints {session id: {at (ms), text, list}}: list holds each open question, oldest first; at and text are
# the latest one's. A question is what a turn's wrap-up asks, a question card, a list of them anywhere in a
# reply ("Questions for you"), or the one a reply without a wrap-up ends on. They stay until you write in that
# chat, whatever its title says and even if it goes on by itself or another chat writes to it. No AI.

NEEDS = os.path.join(DATA, "chat-needs.json")
NEEDS_DAYS = 14


def is_reply(line):
    """A message of yours; not another chat's, a notice, a command's output or a summary."""
    if b'"type":"user"' not in line or b'"tool_use_id"' in line or b'"isCompactSummary":true' in line:
        return False
    try:
        o = json.loads(line)
    except ValueError:
        return False
    if o.get("type") != "user" or o.get("isSidechain") or o.get("isCompactSummary"):
        return False
    kind = o["origin"].get("kind") if isinstance(o.get("origin"), dict) else None
    if kind == "human":
        return True
    content = (o.get("message") or {}).get("content")
    if isinstance(content, list):
        content = " ".join(c.get("text", "") for c in content if isinstance(c, dict) and c.get("type") == "text")
    return kind is None and not o.get("isMeta") and isinstance(content, str) and worth(clean(content))


def ask_card(line):
    """(card id, question) when this line puts a question card up."""
    if b'"AskUserQuestion"' not in line or b'"tool_use"' not in line:
        return None
    try:
        o = json.loads(line)
        for c in (o.get("message") or {}).get("content") or []:
            if o.get("type") == "assistant" and not o.get("isSidechain") and isinstance(c, dict) and c.get("type") == "tool_use" and c.get("name") == "AskUserQuestion":
                asked = (c.get("input") or {}).get("questions") or [{}]
                return c.get("id", ""), str(asked[0].get("question") or "A question for you")
    except (ValueError, AttributeError, TypeError, IndexError):
        pass
    return None


LIST_ITEM = re.compile(r"^\s*(?:[-*•]|\d+[.)])\s+(.+)")
# A line of its own over a list: "Questions for you", "**Waiting for you**", "## Your call".
ASK_HEAD = re.compile(r"^(?:(?:\w+ ){0,3}questions?(?: (?:for|to) you\b.*)?|(?:still )?(?:waiting (?:for|on)|needs?|needed from|(?:what )?i need from) you\b.*|(?:for )?you(?:r call| to decide| need to decide)\b.*|your (?:decisions?|answers?|input|ok)\b.*|decisions? for you\b.*)$", re.I)


def listed_questions(text):
    """The questions a reply lists for you, wherever they stand in it. Only under a heading that says so: a
    list without one may be part of a draft, with questions for somebody else."""
    found, under, fenced = [], "", False
    for line in (text or "").splitlines():
        if line.lstrip().startswith("```"):
            fenced = not fenced
        if fenced or line.lstrip().startswith((">", "```")) or not line.strip():
            continue
        item = LIST_ITEM.match(line)
        if not item:
            head = line.strip().strip("*_# ").rstrip(":").strip()
            is_head = len(head) < 70 and ASK_HEAD.match(head)
            under = "" if not is_head else "asks" if re.search(r"question", head, re.I) else "all"
            continue
        said = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", re.sub(r"[*`]+", "", item.group(1))).strip()
        if under == "all" or (under and re.search(r"\w\?(?:\s|$)", said)):
            found.append(said[:300])
    return found[:8]


def ms(at):
    try:
        return int(datetime.fromisoformat(at.replace("Z", "+00:00")).timestamp() * 1000)
    except ValueError:
        return 0


def open_needs():
    kept, new, found = load(NEEDS, {}), {"_v": 3}, {}
    if kept.get("_v") != 3:
        kept = {}
    for rec in {r["sessionId"]: r for r in records.values() if r.get("sessionId")}.values():
        cli = rec.get("cliSessionId")
        if rec.get("isArchived") or not cli or (rec.get("lastActivityAt") or 0) < (time.time() - NEEDS_DAYS * 86400) * 1000:
            continue
        path = next(iter(glob.glob(f"{HOME}/.claude/projects/*/{cli}.jsonl")), None)
        if not path:
            continue
        st = os.stat(path)
        was = kept.get(cli) or {}
        same = was.get("ino") == st.st_ino and st.st_size >= was.get("offset", 0)
        start = was.get("offset", 0) if same else 0
        asks, card, wrapped = (list(was.get("asks", [])), was.get("card", ""), was.get("wrapped", False)) if same else ([], "", False)

        def add(at, text, card_id=""):
            # Asked again in other words: only the latest wording counts.
            words = ask_words(text)
            asks[:] = [a for a in asks if a["text"] != text and len(words & ask_words(a["text"])) < 0.6 * max(1, min(len(words), len(ask_words(a["text"]))))]
            asks.append({"at": at, "text": text, **({"card": card_id} if card_id else {})})

        with open(path, "rb") as f:
            f.seek(start)
            data = f.read()
        end = data.rfind(b"\n") + 1
        for line in data[:end].splitlines():
            if card and card.encode() in line and b'"tool_result"' in line:
                asks[:], card = [a for a in asks if a.get("card") != card], ""  # you answered the card, or closed it
                continue
            if is_reply(line):
                asks, card, wrapped = [], "", False
                continue
            up = ask_card(line)
            if up:
                card = up[0]
                add(ms(json.loads(line).get("timestamp", "")), up[1][:300], card)
                continue
            asked = wrap_ask(line)
            if asked is not None:
                wrapped = True
                if asked.strip():
                    add(ms(json.loads(line).get("timestamp", "")), asked.strip()[:300])
                continue
            closed = turn_end("claude", line)
            if closed:
                listed = listed_questions(closed[2]) if closed[0] == "end" else []
                last = question(closed[2]) if closed[0] == "end" and not wrapped else ""
                for text in [*listed, *([last] if last and not any(last in q for q in listed) else [])]:
                    add(ms(closed[1]), text)
                wrapped = False
        asks = asks[-8:]
        new[cli] = {"ino": st.st_ino, "offset": start + end, "asks": asks, "card": card, "wrapped": wrapped}
        if asks:
            found[rec["sessionId"]] = {"at": max(a["at"] for a in asks), "text": asks[-1]["text"], "list": [a["text"] for a in asks]}
    tmp = f"{NEEDS}.{os.getpid()}"
    with open(tmp, "w") as f:
        json.dump(new, f)
    os.replace(tmp, NEEDS)
    return found


if "--needs" in sys.argv:
    json.dump(open_needs(), sys.stdout)
    sys.exit(0)

if "--sent" in sys.argv:
    json.dump(sent_tasks(), sys.stdout)
    sys.exit(0)

# What you typed in each chat, for matching new tasks to it; ids as the panel knows them.
typed = {}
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
            entry = {**read_new(path, entry, pick_claude_all, "claude"), "size": st.st_size, "mtime": st.st_mtime_ns}
        except OSError:
            continue
    fresh[key] = entry
    rec = records.get(cli)
    if rec and IGNORE & {rec.get("cliSessionId"), rec.get("lastAssistantCliSessionId"), *(rec.get("priorCliSessionIds") or [])}:
        continue
    if not rec or rec.get("isArchived"):
        continue  # not a chat in the app (a background helper), or one you cleared
    said = [s for s in entry["said"] if s["at"] >= iso(SINCE) and not s.get("sent")]
    got = [{"at": s["at"], "text": s["text"]} for s in entry["said"] if s["at"] >= iso(SINCE) and s.get("sent")]
    if not said:
        continue
    rows.append({
        "key": key,
        "source": "claude",
        "title": rec.get("title") or "Untitled",
        "project": project_of(rec.get("cwd") or rec.get("originCwd") or ""),
        "url": f"claude://claude.ai/epitaxy/{rec['sessionId']}",
        "at": said[-1]["at"],
        **state_of(key, path, st, max(m["at"] for m in [*said, *got]), rec.get("title") or ""),
        "said": said,
        "got": got,
        "asks": entry.get("asks", []),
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
                entry = {**read_new(path, entry, pick_codex, "codex"), "size": st.st_size, "mtime": st.st_mtime_ns}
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
            **state_of(key, path, st, said[-1]["at"]),
            "said": said,
            "asks": entry.get("asks", []),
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
            entry = {**read_new(path, entry, pick_antigravity, "antigravity"), "size": st.st_size, "mtime": st.st_mtime_ns}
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
        **state_of(key, path, st, said[-1]["at"]),
        "said": said,
        "asks": entry.get("asks", []),
    })

for key, chat in load(CHATGPT, {}).items():
    said = [s for s in chat.get("said", []) if s["at"] >= iso(SINCE)][-KEEP:]
    if not said:
        continue
    rows.append({
        "key": key,
        "source": "chatgpt",
        "title": chat.get("title") or "ChatGPT chat",
        "project": "No folder",
        "cwd": "",
        "url": "",  # ChatGPT can't be told which chat to open
        "at": said[-1]["at"],
        "state": "done",  # it answers at once; only what you say you must do yourself is listed
        "ask": "",
        "said": said,
    })

os.makedirs(DATA, exist_ok=True)
with open(CACHE, "w") as f:
    json.dump(fresh, f)

# A chat that moved to a new log is read there; its older logs have nothing open.
newest = {}
for row in rows:
    if row["source"] == "claude" and row["at"] > newest.get(row["url"], ""):
        newest[row["url"]] = row["at"]
for row in rows:
    if row["source"] == "claude" and row["at"] < newest[row["url"]]:
        # Its open questions move along, unless something you wrote later answers them.
        last = next(r for r in rows if r["url"] == row["url"] and r["at"] == newest[row["url"]])
        known = {a["at"] for a in last["asks"]}
        later = [m["text"] for m in [*last["said"], *last["got"]] if m["at"] > row["at"]]
        moved = [a for a in row["asks"] if a["at"] not in known and a["at"] > row["said"][0]["at"] and not any(answers(dict(a), x) for x in later)]
        last["asks"] = sorted([*moved, *last["asks"]], key=lambda a: a["at"])
        row.update(state="done", ask="", asks=[])

with open(STATES, "w") as f:
    json.dump(new_states, f)
for row in rows:
    name = row["url"].rsplit("/", 1)[-1] if row["source"] == "claude" else row["key"]
    if name:
        typed[name] = (typed.get(name, "") + " " + " ".join(m["text"] for m in row["said"])).strip()[-3000:]
with open(os.path.join(DATA, "chat-words.json"), "w") as f:
    json.dump(typed, f)

for row in rows:
    # A Claude chat that calls itself done has settled what you wrote past; a question left at its very end stays.
    if row["source"] == "claude" and re.search(r"[–-]\s*done\s*$", row["title"], re.I):
        row["asks"] = [a for a in row["asks"] if "next" not in a]
    row["sig"] = hashlib.sha1(json.dumps([row["title"], row["said"]]).encode()).hexdigest()[:12]
rows.sort(key=lambda r: r["at"], reverse=True)
json.dump(rows, sys.stdout)
