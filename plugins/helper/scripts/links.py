"""Prints the links you worked on in the past month as JSON, newest first.

Sources, all yours only:
  - local dev servers that are running now and open a page (no backends, nothing stopped)
  - your GitHub Pages sites and the homepage links on your GitHub repos
  - your Hugging Face Spaces
  - your published ChatGPT sites (<name>.<you>.chatgpt.site)
  - any of those mentioned in your Claude, Codex, Antigravity or ChatGPT chats, dated by the last mention
  - sites a chat deployed (Vercel, Netlify, Cloudflare, ...), when its log shows the deploy finishing
Each row: {kind: "localhost"|"pages"|"space"|"site"|"chatgpt", title, url, at (ISO, UTC), detail}.

Usage: links.py <data folder> [--local]. --local prints only the running local pages, which
takes a moment instead of reading your chats. The data folder keeps links-cache.json (what each chat
file contained, so only changed chats are read again) and links-config.json
({"huggingface": "<name>"} when it can't be found from your git remotes,
"chatgpt": "<name>" for your ChatGPT sites' address, and
"ignore_chats": [session ids] for chats whose mentions shouldn't count, like the one that
built this panel).
"""
import glob
import html
import json
import os
import re
import subprocess
import sys
import urllib.request
from datetime import datetime, timedelta, timezone

HOME = os.path.expanduser("~")
DATA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
CACHE = os.path.join(DATA, "links-cache.json")
CONFIG = os.path.join(DATA, "links-config.json")
LOCAL_ONLY = "--local" in sys.argv
DAYS = 31
NOW = datetime.now(timezone.utc)
SINCE = NOW - timedelta(days=DAYS)
DEV = {"node", "python", "python3", "ruby", "deno", "bun", "java", "php", "uvicorn", "gunicorn", "hugo", "jekyll", "next-server", "vite", "esbuild", "go", "cargo", "dotnet", "flask"}
REPO_DIRS = [f"{HOME}/Documents/GitHub", f"{HOME}/GitHub", f"{HOME}/code", f"{HOME}/Projects", f"{HOME}/Desktop"]


def run(argv, timeout=30):
    try:
        return subprocess.run(argv, capture_output=True, text=True, timeout=timeout).stdout
    except Exception:
        return ""


def iso(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse(ts):
    try:
        return datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
    except Exception:
        return None


def load(path, default):
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return default


# ---- who you are -------------------------------------------------------------

config = load(CONFIG, {})
github = config.get("github") or ("" if LOCAL_ONLY else run(["gh", "api", "user", "--jq", ".login"]).strip())
hf = config.get("huggingface")
if not hf and not LOCAL_ONLY:
    for base in REPO_DIRS:
        for cfg in glob.glob(f"{base}/*/.git/config"):
            try:
                m = re.search(r"huggingface\.co/spaces/([A-Za-z0-9_-]+)/", open(cfg).read())
            except OSError:
                m = None
            if m:
                hf = m.group(1)
                break
        if hf:
            break

links = {}  # url -> row


def norm(kind, url):
    return url.rstrip("/") + "/" if kind in ("pages", "space", "chatgpt") else url


def pretty(slug):
    small = {"ai": "AI", "ml": "ML", "llm": "LLM", "gpu": "GPU", "phd": "PhD", "hvac": "HVAC", "ui": "UI", "api": "API"}
    return " ".join(small.get(w.lower(), w.capitalize()) for w in re.split(r"[-_]+", slug) if w)


def add(kind, title, url, at, detail=""):
    url = norm(kind, url)
    row = links.get(url)
    if row is None:
        links[url] = {"kind": kind, "title": title, "url": url, "at": at or "", "detail": detail}
        return
    if at and at > row["at"]:
        row["at"] = at
    if detail and not row["detail"]:
        row["detail"] = detail


# ---- running local pages -----------------------------------------------------

# Titles a starter template leaves in place; the folder's name says more.
PLAIN_TITLES = {"", "vite app", "react app", "document", "untitled", "index", "home", "localhost", "create next app"}
NO_PROXY = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def page_title(url):
    """The title of the page a server opens, "" when it has none, None when there is no page:
    an API, a backend, an error, or only a list of files."""
    try:
        req = urllib.request.Request(url, headers={"Accept": "text/html"})
        with NO_PROXY.open(req, timeout=4) as r:
            if "html" not in (r.headers.get("Content-Type") or "").lower():
                return None
            body = r.read(200_000).decode("utf-8", "replace")
    except Exception:
        return None
    m = re.search(r"<title[^>]*>(.*?)</title>", body, re.S | re.I)
    title = re.sub(r"\s+", " ", html.unescape(m.group(1))).strip() if m else ""
    if title.lower().startswith(("directory listing for", "index of /")):
        return None
    return title


out = run(["lsof", "-nP", "-iTCP", "-sTCP:LISTEN", "-F", "pcn"])
pid = cmd = None
seen = set()
local = {}  # (title, folder) -> (started, url), so a site started twice shows once
for line in out.splitlines():
    tag, val = line[:1], line[1:]
    if tag == "p":
        pid = val
    elif tag == "c":
        cmd = val
    elif tag == "n" and pid and cmd:
        name = cmd.split("/")[-1]
        if name not in DEV and not name.lower().startswith(("python", "node")):
            continue
        port = val.rsplit(":", 1)[-1]
        if not port.isdigit() or (pid, port) in seen:
            continue
        seen.add((pid, port))
        cwd = ""
        for l in run(["lsof", "-a", "-p", pid, "-d", "cwd", "-Fn"]).splitlines():
            if l.startswith("n"):
                cwd = l[1:]
        if "/Library/Application Support/Claude/" in cwd and "scratch-workspaces" not in cwd:
            continue  # the app's own helpers
        url = f"http://localhost:{port}"
        title = page_title(url)
        if title is None:
            continue
        started = run(["ps", "-o", "lstart=", "-p", pid]).strip()
        try:
            at = iso(datetime.strptime(started, "%a %b %d %H:%M:%S %Y").astimezone())
        except ValueError:
            at = iso(NOW)
        folder = os.path.basename(cwd.rstrip("/")) if cwd and cwd != "/" else ""
        if title.lower() in PLAIN_TITLES or title.lower().startswith("vite +"):
            title = pretty(folder) or "Local page"
        if at > local.get((title, folder), ("", ""))[0]:
            local[(title, folder)] = (at, url)
for (title, folder), (at, url) in local.items():
    add("localhost", title, url, at, "local")

if LOCAL_ONLY:
    json.dump(sorted(links.values(), key=lambda r: r["at"], reverse=True), sys.stdout)
    sys.exit(0)

# ---- GitHub: Pages sites and repo homepages ----------------------------------

pages_title = {}
if github:
    raw = run(["gh", "api", "user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member",
               "--jq", "[.[] | {name: .full_name, pushed: .pushed_at, pages: .has_pages, home: (.homepage // \"\")}]"], timeout=40)
    try:
        repos = json.loads(raw or "[]")
    except ValueError:
        repos = []
    for repo in repos:
        pushed = repo.get("pushed") or ""
        short = repo["name"].split("/")[-1]
        if repo.get("pages"):
            url = run(["gh", "api", f"repos/{repo['name']}/pages", "--jq", ".html_url"]).strip()
            if url:
                add("pages", short, url, pushed, repo["name"])
                pages_title[norm("pages", url)] = short
        home = (repo.get("home") or "").strip()
        if home.startswith("http") and not home.startswith(("https://github.com", "http://github.com")):
            add("site", short, home, pushed, repo["name"])

# ---- Hugging Face Spaces -----------------------------------------------------

space_title = {}
if hf:
    raw = run(["curl", "-s", "--max-time", "15", f"https://huggingface.co/api/spaces?author={hf}&full=true"])
    try:
        for space in json.loads(raw or "[]"):
            sid = space.get("id", "")
            title = (space.get("cardData") or {}).get("title") or sid.split("/")[-1]
            last = parse(space.get("lastModified", ""))
            url = f"https://huggingface.co/spaces/{sid}"
            add("space", title, url, iso(last) if last else "", sid)
            space_title[norm("space", url)] = title
    except ValueError:
        pass

# ---- mentions in your Claude, Codex, Antigravity and ChatGPT chats (past month) ----

patterns = []
needles = []
if github:
    patterns.append(("pages", re.compile(r"https?://%s\.github\.io/[A-Za-z0-9._-]+" % re.escape(github), re.I)))
    needles += ["-i", "-e", f"{github}.github.io/"]
if hf:
    patterns.append(("space", re.compile(r"https?://huggingface\.co/spaces/%s/[A-Za-z0-9_-]+" % re.escape(hf), re.I)))
    needles += ["-e", f"huggingface.co/spaces/{hf}/"]
chatgpt = config.get("chatgpt")
if chatgpt:
    patterns.append(("chatgpt", re.compile(r"https?://[a-z0-9-]+\.%s\.chatgpt\.site" % re.escape(chatgpt), re.I)))
    needles += ["-e", f".{chatgpt}.chatgpt.site"]
# Anyone can have a site on these, so one counts only right after what a finished deploy prints.
HOSTS = ("vercel.app", "netlify.app", "pages.dev", "workers.dev", "web.app", "fly.dev", "onrender.com", "surge.sh")
DEPLOYED = re.compile(
    r"(?:deployment complete|take a peek over at|aliased:?|production:|website url:|production url:|hosting url:|published to|deployed to)"
    r"[^\"]{0,80}?(https://[a-z0-9-]+(?:\.[a-z0-9-]+)?\.(?:%s))" % "|".join(map(re.escape, HOSTS)), re.I)
patterns.append(("site", DEPLOYED))
for host in HOSTS:
    needles += ["-e", f".{host}"]
# Claude and Codex call it timestamp, Antigravity created_at.
STAMP = re.compile(r'"(?:timestamp|created_at)"\s*:\s*"([^"]+)"')

IGNORE = set(config.get("ignore_chats", []))
# A line naming this many of your links at once is a listing (a search, a file dump), not work on one.
LISTING = 4

NEEDLES = [n.lower().encode() for n in needles if n not in ("-i", "-e")]


def new_lines(path, entry):
    try:
        with open(path, "rb") as f:
            f.seek(entry["read"])
            for raw in f:
                if not raw.endswith(b"\n"):
                    return  # still being written; read whole next time
                entry["read"] += len(raw)
                yield raw
    except OSError:
        return


# What each chat contained is only reused while the set of addresses looked for is the same.
SIGNATURE = "v4 " + " ".join(needles)
cache = load(CACHE, {})
if cache.get("_signature") != SIGNATURE:
    cache = {}
fresh = {"_signature": SIGNATURE}
if patterns:
    chats = glob.glob(f"{HOME}/.claude/projects/*/*.jsonl") + glob.glob(f"{HOME}/.codex/sessions/**/*.jsonl", recursive=True)
    chats += glob.glob(f"{HOME}/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl")
    for path in chats:
        try:
            st = os.stat(path)
        except OSError:
            continue
        if os.path.basename(path).rsplit(".", 1)[0] in IGNORE:
            continue
        if datetime.fromtimestamp(st.st_mtime, timezone.utc) < SINCE:
            continue
        # Logs only grow, so each is read on from where the last look ended.
        entry = cache.get(path)
        if not entry or entry["read"] > st.st_size:
            entry = {"read": 0, "found": {}}
        fresh[path] = entry
        if entry["read"] == st.st_size:
            continue
        found = entry["found"]
        for raw in new_lines(path, entry):
            low = raw.lower()  # plain searches: far quicker than one pattern over gigabytes of logs
            if not any(n in low for n in NEEDLES):
                continue
            line = raw.decode("utf-8", "replace")
            m = STAMP.search(line)
            if not m:
                continue  # summaries and titles carry no time of their own
            at = m.group(1)
            if '"source":"SYSTEM"' in line.replace('": "', '":"'):
                continue  # what Antigravity tells its model, not the chat itself
            named = {u.lower().rstrip("/") for _, rx in patterns for u in rx.findall(line)}
            if len(named) >= LISTING:
                continue
            for kind, rx in patterns:
                for url in rx.findall(line):
                    url = norm(kind, re.sub(r"\.(html?|json|xml|jpe?g|png|svg|pdf|css|js)$", "", url, flags=re.I))
                    if kind == "pages" and "." in url.rstrip("/").rsplit("/", 1)[-1]:
                        continue  # a file at the site root, not a site
                    if at > found.get(url, ["", ""])[1]:
                        found[url] = [kind, at]

# ChatGPT's chats, as chatgpt_chats.py read them off the screen.
for key, chat in load(os.path.join(DATA, "chatgpt-chats.json"), {}).items():
    found = {}
    for text, at in [*chat.get("links", {}).items(), *((m["text"], m["at"]) for m in chat.get("said", []))]:
        for kind, rx in patterns:
            for url in rx.findall(text) if kind != "site" else []:
                url = norm(kind, url)
                if at > found.get(url, ["", ""])[1]:
                    found[url] = [kind, at]
    fresh[key] = {"found": found}

# Addresses as GitHub and Hugging Face spell them; chats get the case wrong or cut them short.
KNOWN = {u.lower(): u for u in [*pages_title, *space_title]}
# Those that turned out not to exist; a page published later is listed by its host.
gone = dict.fromkeys(cache.get("_gone", []), True)


def real(kind, url):
    """The address as its host spells it, or "" when there is no such page."""
    if kind not in ("pages", "space") or url.lower() in KNOWN:
        return KNOWN.get(url.lower(), url)
    if url not in gone:
        gone[url] = run(["curl", "-s", "-o", "/dev/null", "-L", "--max-time", "8", "-w", "%{http_code}", url]) in ("404", "401", "410")
    return "" if gone[url] else url


for path, entry in fresh.items():
    if path.startswith("_"):
        continue
    for url, (kind, at) in entry["found"].items():
        url = real(kind, url) if (parse(at) or NOW) >= SINCE else ""
        if not url:
            continue
        stamp = iso(parse(at)) if parse(at) else at
        if kind == "pages":
            add("pages", pages_title.get(url) or url.rstrip("/").split("/")[-1], url, stamp)
        elif kind == "chatgpt":
            add("chatgpt", pretty(url.split("//", 1)[-1].split(".", 1)[0]), url, stamp, "ChatGPT site")
        elif kind == "site":
            add("site", pretty(url.split("//", 1)[-1].split(".", 1)[0]), url.lower().rstrip("/") + "/", stamp)
        else:
            add("space", space_title.get(url) or url.rstrip("/").split("/")[-1], url, stamp)

fresh["_gone"] = sorted(u for u, is_gone in gone.items() if is_gone)
os.makedirs(DATA, exist_ok=True)
with open(f"{CACHE}.{os.getpid()}", "w") as f:
    json.dump(fresh, f)
os.replace(f"{CACHE}.{os.getpid()}", CACHE)

# ---- past month only, newest first ------------------------------------------

rows = [r for r in links.values() if r["kind"] == "localhost" or (parse(r["at"]) and parse(r["at"]) >= SINCE)]
rows.sort(key=lambda r: r["at"], reverse=True)
json.dump(rows, sys.stdout)
