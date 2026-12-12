"""Prints upcoming due dates found in course outlines on the Desktop, as JSON.

Reads every PDF or Word file in a "Course Information" folder and keeps the
lines that say "Due: <date>", titled by the nearest heading above them.
"""
import glob
import json
import os
import re
import subprocess
import sys
from datetime import date, datetime

MONTHS = "january february march april may june july august september october november december".split()
DUE = re.compile(r"due[:\s]+(?:\w+day,?\s+)?([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})", re.I)
TITLE = re.compile(r"^(project|assignment|lab|quiz|report|presentation|midterm|final|exam|homework|essay|test)\b.*", re.I)


def text_of(path):
    try:
        if path.lower().endswith(".pdf"):
            return subprocess.run(["pdftotext", "-layout", path, "-"], capture_output=True, text=True, timeout=20).stdout
        return subprocess.run(["textutil", "-convert", "txt", "-stdout", path], capture_output=True, text=True, timeout=20).stdout
    except Exception:
        return ""


def course_of(path):
    # The folder above "Course Information", e.g. "Intro to Physics".
    return os.path.basename(os.path.dirname(os.path.dirname(path)))


def main():
    home = os.path.expanduser("~")
    files = []
    for pattern in ("Desktop/*/*/*/Course Information/*", "Desktop/*/*/Course Information/*"):
        files += glob.glob(os.path.join(home, pattern))
    today = date.today()
    found, seen = [], set()
    for path in sorted(set(files)):
        if not path.lower().endswith((".pdf", ".docx", ".doc")):
            continue
        lines = [l.strip() for l in text_of(path).splitlines()]
        for i, line in enumerate(lines):
            m = DUE.search(line)
            if not m or m.group(1).lower() not in MONTHS:
                continue
            due = date(int(m.group(3)), MONTHS.index(m.group(1).lower()) + 1, int(m.group(2)))
            if due < today:
                continue
            title = next((lines[j] for j in range(i, max(-1, i - 8), -1) if TITLE.match(lines[j])), "Due")
            title = re.sub(r"\s{2,}.*$", "", title)[:60]
            key = (course_of(path), title, due)
            if key in seen:
                continue
            seen.add(key)
            found.append({"title": title, "course": course_of(path), "due": due.isoformat(), "file": path})
    found.sort(key=lambda x: x["due"])
    json.dump(found, sys.stdout)


main()
