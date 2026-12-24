"""Documents your Codex and Claude chats worked on lately: [{path, name, used, from}]. No AI.

A file counts when a chat's log names it and it changed after that chat began, or the day before:
work is often carried on in a new chat. Older files a chat only read are left out. Logs only grow: how far each was read is kept in <data>/chat-files-cache.json.
"""
import glob
import json
import os
import re
import sqlite3
from datetime import datetime, timezone

HOME = os.path.expanduser("~")
NAMED = re.compile(re.escape(HOME.encode()) + rb'/[^"\\\n<>`|*?]{1,400}?\.(?:pptx|docx|xlsx|pdf|key|pages|numbers)\b', re.I)
# Working copies and app internals, not your documents.
SKIP = re.compile(r"/\.|/Library/|/node_modules/|/(?:tmp|temp|cache|build|dist|venv|site-packages|__pycache__)/|/~\$", re.I)


# How long before a chat began a file may have changed.
CARRIED_ON = 86400


def load(path):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def chats(since):
    """(app, log file, when the chat began) for chats active since then."""
    dbs = sorted(glob.glob(f"{HOME}/.codex/state_*.sqlite"), key=lambda p: int(re.search(r"_(\d+)\.sqlite$", p).group(1)))
    if dbs:
        try:
            con = sqlite3.connect(f"file:{dbs[-1]}?mode=ro", uri=True)
            # A source in braces is a helper Codex started by itself.
            found = con.execute("select rollout_path, created_at from threads where source not like '{%' and updated_at > ?", (since,)).fetchall()
            con.close()
            for path, began in found:
                yield "Codex", path, began
        except sqlite3.Error:
            pass
    for path in glob.glob(f"{HOME}/.claude/projects/*/*.jsonl"):
        try:
            st = os.stat(path)
        except OSError:
            continue
        if st.st_mtime > since:
            yield "Claude", path, st.st_birthtime


def chat_files(data, since):
    cache_path = os.path.join(data, "chat-files-cache.json")
    cache, fresh, best = load(cache_path), {}, {}
    for app, log, began in chats(since):
        entry = cache.get(log) or {"at": 0, "paths": []}
        try:
            size = os.path.getsize(log)
            if size < entry["at"]:
                entry = {"at": 0, "paths": []}
            paths = set(entry["paths"])
            if size > entry["at"]:
                with open(log, "rb") as f:
                    f.seek(entry["at"])
                    for line in f:
                        if not line.endswith(b"\n"):
                            break  # still being written; read whole next time
                        entry["at"] += len(line)
                        for m in NAMED.finditer(line):
                            path = m.group().decode("utf-8", "ignore")
                            paths.add(path[path.rfind(HOME + "/"):])
        except OSError:
            continue
        # One that isn't there yet may still be made, so every name is kept.
        fresh[log] = {"at": entry["at"], "paths": sorted(p for p in paths if not SKIP.search(p[len(HOME):]))}
        for path in fresh[log]["paths"]:
            try:
                changed = os.stat(path).st_mtime
            except OSError:
                continue
            if changed >= max(began - CARRIED_ON, since) and changed > best.get(path, (0, ""))[0]:
                best[path] = (changed, app)
    os.makedirs(data, exist_ok=True)
    with open(f"{cache_path}.{os.getpid()}", "w") as f:
        json.dump(fresh, f)
    os.replace(f"{cache_path}.{os.getpid()}", cache_path)
    return [
        {"path": p, "name": os.path.basename(p), "used": datetime.fromtimestamp(t, timezone.utc).isoformat(), "from": app}
        for p, (t, app) in best.items()
    ]


COUNT = re.compile(r"\(\d+-(\d+)\)$")


def versions(paths):
    """{path: key}: versions of one document share a key, whatever their folder or file type.

    "Report v3", "Report (2)", "Report final" and "Report - corrected" are all Report, and so is
    "Responses(1-47)" of "Responses(1-39)". "Report 2" is only when there is a "Report" too, the way
    Finder names copies: "Invoice 8" and "Invoice 9" are two invoices.
    """
    def plain(text):
        return " ".join(re.findall(r"[^\W_]+", text.lower()))

    stems = {}
    for path in paths:
        stem = COUNT.sub("", os.path.splitext(os.path.basename(path))[0].strip())
        while True:
            shorter = re.sub(r"(?:[\s_-]+(?:v\d{1,3}|final|revised|corrected|updated|latest|copy)|\s*\(\d{1,2}\))$", "", stem, flags=re.I).strip()
            if shorter in ("", stem):
                break
            stem = shorter
        stems[path] = stem
    known = {plain(s) for s in stems.values()}
    keys = {}
    for path, stem in stems.items():
        unnumbered = plain(re.sub(r"[\s_-]+\d{1,2}$", "", stem))
        keys[path] = unnumbered if unnumbered in known else plain(stem)
    return keys


def count_of(path):
    """47 for "Responses(1-47).xlsx": the version with more in it is the later one."""
    m = COUNT.search(os.path.splitext(os.path.basename(path))[0].strip())
    return int(m.group(1)) if m else 0
