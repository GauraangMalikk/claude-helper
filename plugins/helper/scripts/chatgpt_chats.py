"""Keeps what you typed in ChatGPT chats, read live from the ChatGPT window, for the task list.

ChatGPT keeps its chats encrypted on this Mac, so they are read off the screen instead, the way a
screen reader does: chatgpt_window.swift (built once with swiftc) prints the messages you typed in
the chats open on screen. New ones are added to <data>/chatgpt-chats.json with the time they were
first seen: {key: {title, said: [{at, text}], links: {url: at}, seen}}. Prints {"new": n}. No AI, no clicks.

Usage: chatgpt_chats.py <data folder>
"""
import hashlib
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "data")
SOURCE = os.path.join(HERE, "chatgpt_window.swift")
BINARY = os.path.join(DATA, "bin", "chatgpt-window")
SAVED = os.path.join(DATA, "chatgpt-chats.json")
KEEP = 40
# Only links to the kinds of sites the Links section lists are kept; links.py picks yours.
SITE = re.compile(r"https?://(?:[a-z0-9-]+\.github\.io/|huggingface\.co/spaces/|[a-z0-9.-]+\.chatgpt\.site)", re.I)
FORGET_DAYS = 30
# Titles a chat has before ChatGPT names it.
UNNAMED = {"chatgpt", "new chat", "codex"}
NOW = datetime.now(timezone.utc)


def iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def done(new):
    json.dump({"new": new}, sys.stdout)
    sys.exit(0)


# Nothing to read while ChatGPT isn't open.
if subprocess.run(["pgrep", "-f", "ChatGPT.app/Contents/MacOS"], capture_output=True).returncode != 0:
    done(0)
if not os.path.exists(BINARY) or os.path.getmtime(BINARY) < os.path.getmtime(SOURCE):
    os.makedirs(os.path.dirname(BINARY), exist_ok=True)
    built = subprocess.run(["swiftc", "-O", SOURCE, "-o", BINARY], capture_output=True, text=True, timeout=240)
    if built.returncode != 0:
        sys.stderr.write(built.stderr[-300:])
        sys.exit(1)
try:
    windows = json.loads(subprocess.run([BINARY], capture_output=True, text=True, timeout=40).stdout or "[]")
except (subprocess.TimeoutExpired, ValueError):
    done(0)

try:
    with open(SAVED) as f:
        saved = json.load(f)
except (OSError, ValueError):
    saved = {}

new = 0
for w in windows:
    title = w["title"].strip()
    if title.lower() in UNNAMED:
        continue
    key = "chatgpt:" + hashlib.sha1(title.encode()).hexdigest()[:12]
    chat = saved.setdefault(key, {"title": title, "said": []})
    known = {m["text"] for m in chat["said"]}
    for text in w["said"]:
        if text not in known:
            chat["said"].append({"at": iso(NOW), "text": text[:4000]})
            known.add(text)
            new += 1
    chat["said"] = chat["said"][-KEEP:]
    for url in w.get("links", []):
        if SITE.match(url):
            chat.setdefault("links", {}).setdefault(url, iso(NOW))
    chat["seen"] = iso(NOW)

cutoff = iso(NOW - timedelta(days=FORGET_DAYS))
saved = {k: c for k, c in saved.items() if c.get("seen", "") >= cutoff}
if new or windows:
    os.makedirs(DATA, exist_ok=True)
    with open(SAVED + ".tmp", "w") as f:
        json.dump(saved, f)
    os.replace(SAVED + ".tmp", SAVED)
done(new)
