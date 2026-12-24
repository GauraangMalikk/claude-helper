"""Prints the documents you used most recently, newest first, as JSON: the ones you opened on this
Mac, and the ones your Codex and Claude chats worked on.

Usage: recent_files.py [how many] [data folder]. Chats are only looked at with a data folder.
"""
import json
import os
import subprocess
import sys
import time
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chat_files import chat_files, count_of, versions  # noqa: E402

HOME = os.path.expanduser("~")
KINDS = ("pptx", "docx", "xlsx", "pdf", "key", "pages", "numbers", "md")
DAYS = 14

query = "kMDItemLastUsedDate >= $time.today(-%d) && (%s)" % (
    DAYS,
    " || ".join('kMDItemFSName == "*.%s"c' % k for k in KINDS),
)
paths = subprocess.run(
    ["mdfind", "-onlyin", f"{HOME}/Desktop", "-onlyin", f"{HOME}/Documents", "-onlyin", f"{HOME}/Downloads", query],
    capture_output=True, text=True, timeout=30,
).stdout.splitlines()

rows = []
for path in paths:
    if "/." in path or "/Library/" in path or "~$" in path:
        continue
    out = subprocess.run(["mdls", "-raw", "-name", "kMDItemLastUsedDate", path], capture_output=True, text=True).stdout.strip()
    if not out or out == "(null)":
        continue
    try:
        used = datetime.strptime(out.replace("\u202f", " "), "%Y-%m-%d %I:%M:%S %p %z")
    except ValueError:
        try:
            used = datetime.strptime(out, "%Y-%m-%d %H:%M:%S %z")
        except ValueError:
            continue
    rows.append({"path": path, "name": os.path.basename(path), "used": used.isoformat()})

if len(sys.argv) > 2:
    try:
        made = chat_files(sys.argv[2], time.time() - DAYS * 86400)
    except Exception as err:  # the files you opened still show
        made = []
        sys.stderr.write(f"chats: {err}\n")
    rows += made

# Of each document only the latest version shows; saved as PDF in the same go, the file it was made
# from, as that is the one to edit.
def latest(group):
    when = lambda r: datetime.fromisoformat(r["used"])  # noqa: E731
    last = max(group, key=lambda r: (count_of(r["path"]), when(r)))
    if last["path"].lower().endswith(".pdf"):
        editable = [r for r in group if not r["path"].lower().endswith(".pdf") and count_of(r["path"]) == count_of(last["path"]) and (when(last) - when(r)).total_seconds() < 600]
        if editable:
            return max(editable, key=when)
    return last


keys = versions([r["path"] for r in rows])
groups = {}
for r in rows:
    groups.setdefault(keys[r["path"]], []).append(r)
rows = [latest(g) for g in groups.values()]
rows.sort(key=lambda r: datetime.fromisoformat(r["used"]), reverse=True)
limit = int(sys.argv[1]) if len(sys.argv) > 1 else 6
json.dump(rows[:limit], sys.stdout)
