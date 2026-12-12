"""Prints the "next step" from each project's HANDOFF.md as JSON: {folder: {next, at}}.

Usage: handoffs.py <folder> [<folder> ...]. A folder without HANDOFF.md, or one not touched
in 31 days, is left out. The next step is the last line saying "Next:", "Next step:" or
"Exact next step:"; failing that, the first line under a "Next" heading.
"""
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone

SINCE = datetime.now(timezone.utc) - timedelta(days=31)
INLINE = re.compile(r"(?:^|[.!]\s+)\s*(?:[-*•]\s*)?(?:\*\*)?(?:exact\s+)?next(?:\s+steps?)?(?:\*\*)?\s*:(?:\*\*)?\s*(.+)", re.I)
HEADING = re.compile(r"^\s*(?:#+\s*|\*\*)?\s*(?:exact\s+)?next(?:\s+step)?s?\s*(?:\*\*)?\s*:?\s*$", re.I)

out = {}
for folder in sys.argv[1:]:
    path = os.path.join(folder, "HANDOFF.md")
    try:
        st = os.stat(path)
        text = open(path, encoding="utf-8", errors="replace").read()
    except OSError:
        continue
    at = datetime.fromtimestamp(st.st_mtime, timezone.utc)
    if at < SINCE:
        continue
    lines = text.splitlines()
    nxt = ""
    for line in lines:
        m = INLINE.search(line)
        if m and len(m.group(1).strip()) > 3:
            nxt = m.group(1).strip()
    if not nxt:
        for i, line in enumerate(lines):
            if HEADING.match(line):
                follow = [l.strip(" -*•\t") for l in lines[i + 1:i + 4] if l.strip()]
                if follow:
                    nxt = follow[0]
    out[folder] = {"next": re.sub(r"[*_`]", "", nxt)[:240], "at": at.strftime("%Y-%m-%dT%H:%M:%SZ")}
json.dump(out, sys.stdout)
