"""Prints the documents you used most recently on this Mac, newest first, as JSON."""
import json
import os
import subprocess
import sys
from datetime import datetime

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

rows.sort(key=lambda r: r["used"], reverse=True)
limit = int(sys.argv[1]) if len(sys.argv) > 1 else 6
json.dump(rows[:limit], sys.stdout)
