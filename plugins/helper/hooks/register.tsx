import type { EngineInterface, Register } from 'claude-code'

import type { ArchiveEntry, Ask, CodexChat, DoneItem, Due, Goes, Handoff, LinkRow, Note, PlaudItem, RecentFile, Route, SessionRow, Task, TaskFile, UsageWindow, View, Panel, WithAi } from '../types'

const PANE = 'helper'
// Kept outside the plugin folder, so updating the plugin keeps your tasks and links.
const dataDir = ($: EngineInterface) => `${$.plugin.root.split('/.claude/')[0]}/.claude/helper-data`
const TITLE = 'Helper'
// Drawn at the bottom of the panel, so a stale copy is easy to spot.
const VERSION = 'v0.49.0'
// Opening width when you have never resized the panel.
const DEFAULT_COLUMNS = 48
const POLL_MS = 15_000
const DAY = 86_400_000
// A chat that waits on you shows for this long after its last activity.
// The state the session-label mod puts at the end of a chat's title.
const WAITING = /[–-]\s*(waiting|blocked)\s*$/i
const SCRATCH = '/Library/Application Support/Claude/scratch-workspaces/'

// This chat's own id, as the chat list has it.
const here = { plugin: 'helper', key: 'here' } as const
// The box for a new task: '' while closed, 'open', or 'project' with its project list open too.
const addingTask = { plugin: 'helper', key: 'addingTask' } as const
const USAGE_MS = 60_000
// From this much of a Claude limit on, the panel offers to carry the chat on in another app.
const SWITCH_AT = 80
// From here the limit counts as used up; the notes you write wait until it has reset.
const OUT_AT = 95
const DUE_MS = 6 * 60 * 60_000
// Course due dates further out than this stay off the panel.
const DUE_AHEAD_DAYS = 45
// The project a new task goes to, picked above the add box.
const newProject = { plugin: 'helper', key: 'newProject' } as const
const addingLink = { plugin: 'helper', key: 'addingLink' } as const
// Codex chats from this many days back: their projects join the project list and handoffs.
const CODEX_DAYS = 14
// How often running local pages and HANDOFF.md files are looked at.
const LOCAL_MS = 2 * 60_000
// What the Handoff button asks a chat to do, following your HANDOFF.md convention.
const HANDOFF_PROMPT =
  'Please write or update HANDOFF.md in the project root (25 lines at most): the current objective, what is done and which files changed, any open errors or failing checks, and the exact next step on a line starting "Next:". Another AI (Codex, Antigravity or a new Claude chat) will pick up from it, so make it complete on its own. Then reply with just the next step.'
// Links show for this long after you last touched them.
const LINK_DAYS = 31
// Links shown before "more".
const LINKS_SHOWN = 15
const myLinksFile = ($: EngineInterface) => `${dataDir($)}/my-links.json`
// Links caught from chats as they happen (a deploy, a dev server starting, a link in a reply).
const caughtFile = ($: EngineInterface) => `${dataDir($)}/caught-links.json`
const linksConfigFile = ($: EngineInterface) => `${dataDir($)}/links-config.json`
// A tool call whose command looks like one of these published something.
const DEPLOYS = /\b(deploy|vercel|wrangler|netlify|gh-pages|firebase|flyctl|surge|huggingface-cli|git push)\b/i
// One that starts a dev server.
const SERVES = /\b(npm|pnpm|yarn|bun)\s+(run\s+)?(dev|start|preview|serve)\b|\bvite\b|http\.server|\buvicorn\b|\bflask\b|next dev|\bserve\b|preview_start/i
// A "todo:" line in your own message becomes a task.
const TODO_LINE = /^\s*(?:[-*•]\s*)?todo\s*:\s*(.+)$/i
// Where a prompt came from when you typed it yourself (here or from your phone).
const YOURS = new Set(['composer', 'bridge', 'sdk', 'unclassified'])
// Tasks due this soon are brought up to new chats in their project.
const SOON_DAYS = 3
// The task whose text is showing, by id.
const openTask = { plugin: 'helper', key: 'openTask' } as const
const tasksFile = ($: EngineInterface) => `${dataDir($)}/tasks.json`
// Chats active this many days back are read for tasks, this often.
const TASK_DAYS = 21
const TASKS_MS = 3 * 60_000
// A project's Antigravity chats are first read this far back; older work there is mostly finished.
const FIRST_LOOK_MS = 3 * DAY
const APPS = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity', chatgpt: 'ChatGPT' } as const
// By bundle id: Antigravity IDE is another app.
const OPEN_ANTIGRAVITY = ['open', '-b', 'com.google.antigravity']
// The ChatGPT app (it carries Codex's id now).
const OPEN_CHATGPT = ['open', '-b', 'com.openai.codex']
// How often the open ChatGPT chats are read off the screen; free, so it can be often.
const CHATGPT_MS = 2 * 60_000
// Tasks shown under a project before "more".
const TASKS_SHOWN = 8
// The id of the task being moved to another project.
const movingTask = { plugin: 'helper', key: 'movingTask' } as const
// How much of a task's text the panel shows; all of it is sent or copied.
const WORDS_SHOWN = 1200
// v0.44: the rail (the user calls it the strip), a narrow column down the panel's right edge: what still shows with a browser over the rest.
// RAIL: the columns kept free for it; RAIL_WORD: the letters that fit beside a browser, next to a dot; RAIL_CHATS: names per list.
const RAIL = 8
const RAIL_WORD = 5
const RAIL_CHATS = 4
// What a task a chat has says under it; one to check has its buttons there.
const AI_STATES: Record<WithAi['state'], string> = { sent: 'sent, not picked up yet', working: 'working on it', asks: 'waiting for your answer', stopped: 'stopped before it finished', finished: '' }
// v0.40: "Questions you missed" (what chats asked in their replies) is off, as you don't want replies shown here.
const SHOW_QUESTIONS = false
const DONE_SHOWN = 15
// Recent files shown; more are read, so that the next ones move up when you tick some off.
const FILES_SHOWN = 6
const FILES_READ = 40
// Where a task can be taken. Each logo is drawn beside its button, since a button holds only text.
const PLACES = [
  {
    id: 'claude',
    name: 'Claude',
    logo: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#D97757" d="m19.6 66.5 19.7-11 .3-1-.3-.5h-1l-3.3-.2-11.2-.3L14 53l-9.5-.5-2.4-.5L0 49l.2-1.5 2-1.3 2.9.2 6.3.5 9.5.6 6.9.4L38 49.1h1.6l.2-.7-.5-.4-.4-.4L29 41l-10.6-7-5.6-4.1-3-2-1.5-2-.6-4.2 2.7-3 3.7.3.9.2 3.7 2.9 8 6.1L37 36l1.5 1.2.6-.4.1-.3-.7-1.1L33 25l-6-10.4-2.7-4.3-.7-2.6c-.3-1-.4-2-.4-3l3-4.2L28 0l4.2.6L33.8 2l2.6 6 4.1 9.3L47 29.9l2 3.8 1 3.4.3 1h.7v-.5l.5-7.2 1-8.7 1-11.2.3-3.2 1.6-3.8 3-2L61 2.6l2 2.9-.3 1.8-1.1 7.7L59 27.1l-1.5 8.2h.9l1-1.1 4.1-5.4 6.9-8.6 3-3.5L77 13l2.3-1.8h4.3l3.1 4.7-1.4 4.9-4.4 5.6-3.7 4.7-5.3 7.1-3.2 5.7.3.4h.7l12-2.6 6.4-1.1 7.6-1.3 3.5 1.6.4 1.6-1.4 3.4-8.2 2-9.6 2-14.3 3.3-.2.1.2.3 6.4.6 2.8.2h6.8l12.6 1 3.3 2 1.9 2.7-.3 2-5.1 2.6-6.8-1.6-16-3.8-5.4-1.3h-.8v.4l4.6 4.5 8.3 7.5L89 80.1l.5 2.4-1.3 2-1.4-.2-9.2-7-3.6-3-8-6.8h-.5v.7l1.8 2.7 9.8 14.7.5 4.5-.7 1.4-2.6 1-2.7-.6-5.8-8-6-9-4.7-8.2-.5.4-2.9 30.2-1.3 1.5-3 1.2-2.5-2-1.4-3 1.4-6.2 1.6-8 1.3-6.4 1.2-7.9.7-2.6v-.2H49L43 72l-9 12.3-7.2 7.6-1.7.7-3-1.5.3-2.8L24 86l10-12.8 6-7.9 4-4.6-.1-.5h-.3L17.2 77.4l-4.7.6-2-2 .2-3 1-1 8-5.5Z"/></svg>',
  },
  {
    id: 'codex',
    name: 'Codex',
    logo: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -3 30 30"><rect x="-3" y="-3" width="30" height="30" rx="7" fill="#fff"/><path fill="#000" d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"/></svg>',
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    logo: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="18 18 144 144"><defs><linearGradient id="a" x1="0.2" x2="0.8"><stop offset="0" stop-color="#34A853"/><stop offset=".35" stop-color="#FBBC04"/><stop offset=".7" stop-color="#FF5B45"/><stop offset="1" stop-color="#A078E8"/></linearGradient><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset=".12" stop-color="#3B86FF" stop-opacity="0"/><stop offset=".55" stop-color="#3B86FF"/></linearGradient></defs><path id="p" fill="url(#a)" d="M144.248 149.062C151.748 154.688 162.998 150.938 152.685 140.625C121.748 110.625 128.31 28.125 89.8727 28.125C51.4352 28.125 57.9977 110.625 27.0602 140.625C15.8102 151.875 27.9977 154.688 35.4977 149.062C64.5602 129.375 62.6852 94.6875 89.8727 94.6875C117.06 94.6875 115.185 129.375 144.248 149.062Z"/><path fill="url(#b)" d="M144.248 149.062C151.748 154.688 162.998 150.938 152.685 140.625C121.748 110.625 128.31 28.125 89.8727 28.125C51.4352 28.125 57.9977 110.625 27.0602 140.625C15.8102 151.875 27.9977 154.688 35.4977 149.062C64.5602 129.375 62.6852 94.6875 89.8727 94.6875C117.06 94.6875 115.185 129.375 144.248 149.062Z"/></svg>',
  },
] as const
// Notes are being sent now; a second press waits.
let sendingNotes = false
const answering = new Set<string>()
// What is typed in an open task's box and not saved yet, by task: any button on the task saves it first.
const drafts = new Map<string, string>()
// v0.41: a task a chat already has. fixingTask: the one you are writing a correction for; againTask: the one
// whose next press sends all of it a second time.
const fixingTask = { plugin: 'helper', key: 'fixingTask' } as const
const againTask = { plugin: 'helper', key: 'againTask' } as const
// This chat is reading tasks now; other chats are kept out by the script's lock file.
let readingTasks = false
// Older than this, a question you left or a chat that was cut off is no longer listed as new.
// MINE: something you say you must do yourself: listed even when the chat you said it in is finished.
const OPEN_DAYS = 7
// Questions you wrote past are listed when this fresh; an older one has mostly been overtaken.
const ASK_DAYS = 3
const MINE = /\b(remind me to|don'?t let me forget( to)?|i (still )?(have|need) to (submit|email|e-mail|send|call|book|pay|meet|study|buy|hand in|sign))\b/i
const addingPrompt = { plugin: 'helper', key: 'addingPrompt' } as const
// Tidy asks twice: the first press arms it.
const tidyArmed = { plugin: 'helper', key: 'tidyArmed' } as const
// Emptying Done asks twice too, as it can't be undone.
const clearArmed = { plugin: 'helper', key: 'clearArmed' } as const
// A done chat quiet this long can be tidied away.
const TIDY_MS = 3 * DAY
const EXTRAS_MS = 10 * 60_000
const PLAUD_MS = 30 * 60_000
// Plaud recordings from this many days back are read for action items.
const PLAUD_DAYS = 7
const promptsFile = ($: EngineInterface) => `${dataDir($)}/prompts.json`
const notesFile = ($: EngineInterface) => `${dataDir($)}/notes.json`

type Raw = {
  state?: string
  sessionId: string
  title?: string
  cwd?: string
  isRunning?: boolean
  lastActivityAt?: string
  group?: { id: string; name: string } | null
  link?: string
}

function projectOf(raw: Raw): string {
  if (raw.group?.name) return raw.group.name
  const cwd = raw.cwd ?? ''
  if (cwd === '' || cwd.includes(SCRATCH)) return 'No folder'
  const parts = cwd.split('/').filter(Boolean)
  return parts[parts.length - 1] ?? 'No folder'
}

// What each chat is for, in your words: { "<session id>": "what it covers" }. The surest guide it has.
const scopesFile = ($: EngineInterface) => `${dataDir($)}/chat-scopes.json`
// Every chat found for a task that you used or changed, newest first; they guide the next ones.
const routeLogFile = ($: EngineInterface) => `${dataDir($)}/route-log.json`
const ROUTE_ITEMS = 100
// v0.34: tasks you add find their own chat. goingTask: the one whose chat you are changing.
const goingTask = { plugin: 'helper', key: 'goingTask' } as const
const goingBusy = { plugin: 'helper', key: 'goingBusy' } as const
const SORT_MS = 60_000
// What a chat covers, as written down before v0.35; your own chat-scopes.json wins over it.
const chatNotesFile = ($: EngineInterface) => `${dataDir($)}/chat-notes.json`
// What you typed in each chat lately, written by tasks_source.py.
const chatWordsFile = ($: EngineInterface) => `${dataDir($)}/chat-words.json`
type ChatNote = { text: string; at: number }
// One line of the route log: what you typed, what it said, and your ✓ or ✗ with what it should have been.
// pickIds and fixedId name the chats by id too, since titles change: the current title is shown to the model.
type RouteLog = { at: number; text: string; kind: string; picks: string[]; pickIds?: string[]; project: string; verdict: 'right' | 'wrong'; fixed?: string; fixedId?: string; newChat?: string }

async function readScopes($: EngineInterface): Promise<Record<string, string>> {
  try {
    const raw = JSON.parse(await $.fs.read(scopesFile($))) as unknown
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, string>) : {}
  } catch {
    return {}
  }
}

async function readChatNotes($: EngineInterface): Promise<Record<string, ChatNote>> {
  try {
    const raw = JSON.parse(await $.fs.read(chatNotesFile($))) as unknown
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, ChatNote>) : {}
  } catch {
    return {}
  }
}

// Every chat a request can go to: Claude's, and the other apps' under "codex:<id>" and so on, latest first.
type App = keyof typeof APPS
const appOf = (id: string): App => (/^(codex|antigravity|chatgpt):/.exec(id)?.[1] as App | undefined) ?? 'claude'
function destinations(from: Panel): SessionRow[] {
  const codex = from.codex.map(c => ({
    id: `codex:${c.id}`,
    title: c.title,
    project: c.project,
    isRunning: c.state === 'running',
    lastActivityAt: Date.parse(c.at) || 0,
    link: c.url,
    ...(c.cwd ? { cwd: c.cwd } : {}),
  }))
  // These two apps can't be told which chat to open, so they have no link.
  const others = from.appChats.map(c => ({ id: c.id, title: c.title, project: c.project, isRunning: false, lastActivityAt: Date.parse(c.at) || 0, link: '', ...(c.cwd ? { cwd: c.cwd } : {}) }))
  return [...from.sessions, ...codex, ...others].sort((a, b) => b.lastActivityAt - a.lastActivityAt)
}
const latestIn = (rows: SessionRow[], project: string) => (project && project !== 'No folder' ? rows.find(r => r.project === project) : undefined)
const goesTo = (row: SessionRow, now: number): Goes => ({ kind: 'sure', picks: [{ id: row.id, why: '' }], by: 'you', at: now })

// Finds the chat for each task you added that has none yet, or for the ones named, with your hint.
async function sortTasks($: EngineInterface, ids: string[] = [], hint = '') {
  const wanted = (t: Task) => (ids.length > 0 ? ids.includes(t.id) : t.source === 'you' && !t.goes && !t.handoff)
  const todo = (await readTaskFile($)).tasks.filter(wanted).slice(0, ROUTE_ITEMS)
  if (todo.length === 0 || destinations(panel).length === 0) return
  const now = await $.clock.now()
  const routes = await placeTasks($, destinations(panel), todo, now, hint)
  const asked = new Set(todo.map(t => t.id))
  await changeTasks($, f => ({
    ...f,
    tasks: f.tasks.map(t => {
      // One you picked a chat for in the meantime keeps it.
      if (!asked.has(t.id) || (ids.length === 0 && t.goes)) return t
      const r = routes.find(x => x.taskId === t.id)
      return { ...t, goes: { kind: r?.kind ?? 'unsure', picks: r?.picks ?? [], ...(r?.newChat ? { newChat: r.newChat } : {}), by: 'auto' as const, at: now } }
    }),
  }))
}

async function readRouteLog($: EngineInterface): Promise<RouteLog[]> {
  try {
    const raw = JSON.parse(await $.fs.read(routeLogFile($))) as unknown
    return Array.isArray(raw) ? (raw as RouteLog[]) : []
  } catch {
    return []
  }
}

// ---- Which chat a request belongs in, worked out here from words: no AI, no credits ----
// Words that say nothing about a topic.
const PLAIN = new Set(
  'the and for with into from that this your our all its about can you are what who because too much now want way also does not work well when which will would should have has was use using need needs get one good better best add remove fix check make look please help stuff thing things something isnt doesnt dont cant right turn put set there them they just like some more been out then how why where user done waiting review ongoing blocked help plan'.split(' '),
)
const stem = (w: string) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w)
const topical = (w: string) => w.length > 2 && !PLAIN.has(w)
// Its words, neighbours joined as well ("stream deck" is also "streamdeck"), and addresses like 1.1.1.1.
function wordsOf(text: string): { single: string[]; all: string[] } {
  const raw = text.toLowerCase().replace(/['’]/g, '').match(/[a-z0-9]+/g) ?? []
  const single = [...new Set([...raw.filter(topical).map(stem), ...(text.match(/\d+(?:\.\d+){2,}/g) ?? [])])]
  const joined = raw.slice(1).flatMap((w, i) => (topical(w) && topical(raw[i] ?? '') ? [`${raw[i]}${w}`] : []))
  return { single, all: [...new Set([...single, ...joined])] }
}
const threes = (w: string) => new Set(Array.from({ length: w.length }, (_, i) => ` ${w} `.slice(i, i + 3)))
// 1 for the same word, a little less for a misspelling, 0 for another word.
function alike(a: string, b: string): number {
  if (a === b) return 1
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 3) return 0
  const x = threes(a)
  const y = threes(b)
  let shared = 0
  for (const t of x) if (y.has(t)) shared += 1
  const fit = (2 * shared) / (x.size + y.size)
  return fit >= 0.6 ? fit : 0
}
type Ranked = { row: SessionRow; score: number; words: string[]; isStrong: boolean }
// about: what you wrote on a chat; typed: what you typed in it lately; before: requests you sent it.
type Known = { about: Record<string, string>; typed: Record<string, string>; before: Record<string, string[]> }
function rankChats(text: string, rows: SessionRow[], known: Known, now: number): Ranked[] {
  const asked = wordsOf(text)
  const docs = rows.map(r => {
    const doc = new Map<string, number>()
    const put = (from: string, weight: number) => {
      for (const w of wordsOf(from).all) doc.set(w, Math.min(3, (doc.get(w) ?? 0) + weight))
    }
    put(r.title, 2)
    put(known.about[r.id] ?? '', 1.5)
    put(known.typed[r.id] ?? '', 0.6)
    for (const b of known.before[r.id] ?? []) put(b, 1)
    return doc
  })
  const inChats = new Map<string, number>()
  for (const doc of docs) for (const w of doc.keys()) inChats.set(w, (inChats.get(w) ?? 0) + 1)
  const plain = squash(text)
  return rows
    .map((row, i) => {
      const hits: { word: string; value: number }[] = []
      for (const w of asked.all) {
        let best = 0
        for (const [x, weight] of docs[i] ?? []) {
          const fit = alike(w, x)
          if (fit > 0) best = Math.max(best, fit * Math.min(2, weight) * Math.log(1 + rows.length / (inChats.get(x) ?? 1)))
        }
        if (best > 0) hits.push({ word: w, value: best })
      }
      const project = squash(row.project)
      const isNamed = row.project !== 'No folder' && project.length > 5 && plain.includes(project)
      const days = (now - row.lastActivityAt) / DAY
      const fresh = days < 10 ? 1 : days < 30 ? 0.75 : 0.5
      const score = (hits.reduce((sum, h) => sum + h.value, 0) + (isNamed ? 8 : 0)) * fresh * (known.about[row.id] ? 1.25 : 1) * (appOf(row.id) === 'claude' ? 1 : 0.85)
      const matched = asked.single.filter(w => hits.some(h => h.word === w))
      const isStrong = isNamed || (matched.length > 0 && matched.length / Math.max(1, asked.single.length) >= 0.25)
      const words = hits.sort((a, b) => b.value - a.value).filter(h => asked.single.includes(h.word)).map(h => h.word)
      return { row, score, words: isNamed ? [row.project, ...words] : words, isStrong }
    })
    .sort((a, b) => b.score - a.score)
}
// The least a match must score; words count for more among many chats, so it grows with them (5 for 45 chats).
const routeMin = (chats: number) => 1.3 * Math.log(1 + chats)
// One clear chat, two or three close ones, or none: a new chat, or a reminder when it is only a few words.
function placeText(text: string, rows: SessionRow[], known: Known, now: number): Pick<Route, 'kind' | 'picks' | 'project' | 'newChat'> {
  const good = rankChats(text, rows, known, now).filter(r => r.score >= routeMin(rows.length) && r.isStrong)
  const top = good[0]
  if (!top) {
    const isShort = text.trim().split(/\s+/).length <= 5
    return isShort ? { kind: 'reminder', picks: [], project: '' } : { kind: 'new', picks: [], project: '', newChat: cut(text.replace(/\s+/g, ' '), 50) }
  }
  const close = good.filter(r => r.score >= top.score * 0.75).slice(0, 3)
  const isOneProject = top.row.project !== 'No folder' && close.every(r => r.row.project === top.row.project)
  const picks = (close.length > 1 && !isOneProject ? close : [top]).map(r => ({ id: r.row.id, why: cut(`Matches: ${r.words.slice(0, 4).join(', ')}`, 90) }))
  return { kind: picks.length > 1 ? 'unsure' : 'sure', picks, project: top.row.project }
}

// What the sorter knows about each chat, and what you decided for the very same words before.
async function readKnown($: EngineInterface): Promise<Known & { decided: Map<string, RouteLog> }> {
  const log = await readRouteLog($)
  let typed: Record<string, string> = {}
  try {
    typed = JSON.parse(await $.fs.read(chatWordsFile($))) as Record<string, string>
  } catch {
    // Not written yet.
  }
  const about = { ...Object.fromEntries(Object.entries(await readChatNotes($)).map(([id, n]) => [id, n.text])), ...(await readScopes($)) }
  const before: Record<string, string[]> = {}
  const decided = new Map<string, RouteLog>()
  for (const l of log) {
    const id = l.verdict === 'right' ? l.pickIds?.[0] : l.fixedId
    if (id && (l.verdict === 'wrong' || l.kind === 'sure')) before[id] = [...(before[id] ?? []), l.text].slice(0, 12)
    if (!decided.has(squash(l.text)) && (l.verdict === 'right' || l.fixed)) decided.set(squash(l.text), l)
  }
  return { about, typed, before, decided }
}

// Where one request goes. Your hint comes first, then the project you chose, then what you decided for the same words.
function placeOne(text: string, project: string, hint: string, rows: SessionRow[], known: Awaited<ReturnType<typeof readKnown>>, now: number): ReturnType<typeof placeText> {
  if (hint !== '') {
    if (/^\W*(a |just a |my )?reminder\W*$/i.test(hint)) return { kind: 'reminder', picks: [], project: '' }
    if (/^\W*(a |start a )?new( chat)?\W*$/i.test(hint)) return { kind: 'new', picks: [], project: '', newChat: cut(text.replace(/\s+/g, ' '), 50) }
    const told = placeText(hint, rows, known, now)
    // A hint is about a chat, so its best matches are shown even when the match is weak.
    if (told.picks.length > 0) return told
    const near = rankChats(`${hint} ${text}`, rows, known, now).filter(r => r.score > 0).slice(0, 3)
    return { kind: near.length === 1 ? 'sure' : 'unsure', picks: near.map(r => ({ id: r.row.id, why: cut(`Matches: ${r.words.slice(0, 4).join(', ')}`, 90) })), project: near[0]?.row.project ?? '' }
  }
  const inProject = project !== '' && project !== 'No folder' ? rows.filter(r => r.project === project) : []
  if (inProject.length > 0) {
    const best = rankChats(text, inProject, known, now)[0]
    const row = best && best.score >= routeMin(inProject.length) ? best.row : inProject[0]
    if (row) return { kind: 'sure', picks: [{ id: row.id, why: `Its project: ${project}` }], project }
  }
  const past = known.decided.get(squash(text))
  const pastId = past?.verdict === 'wrong' ? past.fixedId : past?.pickIds?.[0]
  const pastRow = rows.find(r => r.id === pastId)
  if (pastRow) return { kind: 'sure', picks: [{ id: pastRow.id, why: 'You sent this here before' }], project: pastRow.project }
  if (past && (past.fixed === 'reminder' || (past.verdict === 'right' && past.kind === 'reminder'))) return { kind: 'reminder', picks: [], project: '' }
  return placeText(text, rows, known, now)
}

// Says where each task belongs.
async function placeTasks($: EngineInterface, rows: SessionRow[], tasks: Task[], now: number, hint = ''): Promise<Route[]> {
  const known = await readKnown($)
  return tasks.map(task => {
    const from = task.url ? rows.find(r => r.link === task.url) : undefined
    const placed = from && hint === '' ? { kind: 'sure' as const, picks: [{ id: from.id, why: 'The chat it comes from' }], project: from.project } : placeOne(task.title, task.project, hint, rows, known, now)
    return { ...placed, text: task.title, at: now, taskId: task.id }
  })
}

// Keeps whether the chat found for a task was right, by title; fixed is what it should have been: a
// chat's title, 'reminder' or 'new'. The latest ones guide the next answers.
async function logRoute($: EngineInterface, route: Route, verdict: 'right' | 'wrong', fixed?: string, fixedId?: string) {
  const name = (id: string) => destinations(panel).find(r => r.id === id)?.title ?? id
  const entry: RouteLog = {
    at: route.at,
    text: route.text,
    kind: route.kind,
    picks: route.picks.map(pk => name(pk.id)),
    pickIds: route.picks.map(pk => pk.id),
    project: route.project,
    verdict,
    ...(fixed ? { fixed } : {}),
    ...(fixedId ? { fixedId } : {}),
    ...(route.newChat ? { newChat: route.newChat } : {}),
  }
  const log = (await readRouteLog($)).filter(l => !(l.at === entry.at && l.text === entry.text))
  await save($, routeLogFile($), JSON.stringify([entry, ...log].slice(0, 300), null, 1))
}

// Every chat runs its own copy of this mod. What the panels show is kept in data/shared/, so they all
// show the same: one chat reads a thing when it is due, the others take it over within WATCH_MS.
const WATCH_MS = 2_000
// Read by one chat for all; each is a file there. What went wrong in one chat is never shared.
const SHARED = ['sessions', 'asks', 'usage', 'coming', 'codex', 'appChats', 'codexUsed', 'handoffs', 'plaud', 'plaudNote', 'recent', 'links', 'tasksNote'] as const
const NO_VIEW: View = { folded: [], taskFolds: [], archive: [], hiddenLinks: [], plaudTaken: [], doneItems: [] }
const EMPTY: Panel = {
  sessions: [],
  error: '',
  asks: {},
  usage: [],
  usageNote: '',
  coming: [],
  codex: [],
  appChats: [],
  codexUsed: -1,
  handoffs: {},
  plaud: [],
  // Until Plaud has answered once, its section stays hidden.
  plaudNote: 'not read yet',
  recent: [],
  links: [],
  tasksNote: 'Reading your chats for tasks…',
  view: NO_VIEW,
  tasks: [],
  doneTasks: [],
  prompts: [],
  minute: 0,
}
// Everything this chat's panel shows; panelState holds the same, and setting it redraws the panel.
let panel: Panel = EMPTY
const panelState = { plugin: 'helper', key: 'panel' } as const
const sharedFile = ($: EngineInterface, name: string) => `${dataDir($)}/shared/${name}.json`

// Sets a value only when it differs, so nothing is redrawn for no reason. True when it did.
async function setIfNew<K extends keyof Panel>($: EngineInterface, key: K, value: Panel[K]): Promise<boolean> {
  if (JSON.stringify(panel[key]) === JSON.stringify(value)) return false
  panel = { ...panel, [key]: value }
  await $.state.set(panelState, panel)
  return true
}

// Writes a file the panels read, then tells the other chats to look again.
async function save($: EngineInterface, path: string, text: string) {
  await $.fs.write(path, text)
  await $.fs.write(sharedFile($, 'changed'), `${await $.clock.now()} ${path.split('/').pop()}`)
}

// Shows a value here and in every other chat's panel.
async function share<K extends (typeof SHARED)[number]>($: EngineInterface, key: K, value: Panel[K]) {
  if (await setIfNew($, key, value)) await save($, sharedFile($, key), JSON.stringify(value))
}

// True for one chat per interval: that one does the reading for all of them.
async function isMyTurn($: EngineInterface, job: string, every: number): Promise<boolean> {
  const now = await $.clock.now()
  const last = Number(await $.fs.read(sharedFile($, `last-${job}`)).catch(() => '0')) || 0
  if (last <= now && now - last < every * 0.9) return false
  await $.fs.write(sharedFile($, `last-${job}`), String(now))
  return true
}

async function readView($: EngineInterface): Promise<View | undefined> {
  let text: string
  try {
    text = await $.fs.read(sharedFile($, 'view'))
  } catch {
    // Until v0.22 these were in $.store.
    const old = async (key: string) => {
      const saved = await $.store.get(key)
      return Array.isArray(saved) ? (saved as never[]) : []
    }
    return { ...NO_VIEW, taskFolds: await old('taskFolds'), archive: await old('archive'), hiddenLinks: await old('hiddenLinks'), plaudTaken: await old('plaudTaken') }
  }
  try {
    return { ...NO_VIEW, ...(JSON.parse(text) as Partial<View>) }
  } catch {
    // Caught while another chat was writing it; the next look has it.
    return undefined
  }
}

async function changeView($: EngineInterface, change: (v: View) => Partial<View>) {
  const before = (await readView($)) ?? panel.view
  const next = { ...before, ...change(before) }
  await setIfNew($, 'view', next)
  await save($, sharedFile($, 'view'), JSON.stringify(next))
}

// Takes over everything the other chats' panels read or changed.
async function loadShared($: EngineInterface) {
  const kept = await readView($)
  if (kept) await setIfNew($, 'view', kept)
  await showTasks($, await readTaskFile($))
  await setIfNew($, 'prompts', await readPrompts($))
  for (const key of SHARED) {
    try {
      const isNew = await setIfNew($, key, JSON.parse(await $.fs.read(sharedFile($, key))))
      // Another chat can read them, so there is nothing to report here.
      if (isNew && key === 'sessions') await setIfNew($, 'error', '')
    } catch {
      // Not read by any chat yet.
    }
  }
}

async function readNotes($: EngineInterface): Promise<Note[]> {
  try {
    const parsed = JSON.parse(await $.fs.read(notesFile($))) as unknown
    return Array.isArray(parsed) ? (parsed as Note[]) : []
  } catch {
    return []
  }
}

// Notes had a section of their own until v0.24. The ones left become tasks, once.
async function moveNotes($: EngineInterface) {
  const notes = await readNotes($)
  if (notes.length === 0) return
  const asTask = (n: Note): Task => {
    const { title, note } = splitTask(n.text)
    return { id: n.id, title, project: n.project ?? '', source: 'you', at: new Date(n.at).toISOString(), ...(note ? { note } : {}), ...(n.due ? { due: n.due } : {}), ...(n.handoff ? { handoff: true as const } : {}) }
  }
  await changeTasks($, f => {
    const known = new Set([...f.tasks, ...f.done].map(t => t.id))
    const left = notes.filter(n => !known.has(n.id))
    return {
      ...f,
      tasks: [...left.filter(n => !n.done).map(asTask), ...f.tasks],
      done: [...f.done, ...left.filter(n => n.done).map(n => ({ ...asTask(n), doneAt: new Date(n.at).toISOString() }))].sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '')),
    }
  })
  await $.fs.write(`${dataDir($)}/notes-moved.json`, `${JSON.stringify(notes, null, 2)}\n`)
  await $.fs.write(notesFile($), '[]\n')
}

// A task's first line is its title; the lines after it are its note, kept as typed.
function splitTask(input: string): { title: string; note: string } {
  const [first = '', ...rest] = input.trim().split('\n')
  return { title: first.replace(/^\s*[-*•]\s+/, '').trim(), note: rest.join('\n').trim() }
}

// Projects that have chats, most recently used first.
function projectsOf(rows: SessionRow[]): string[] {
  const seen: string[] = []
  for (const row of [...rows].sort((a, b) => b.lastActivityAt - a.lastActivityAt)) {
    if (row.project !== 'No folder' && !seen.includes(row.project)) seen.push(row.project)
  }
  return seen
}

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')

// "@side" or "@side-project" in a note links it to that project; the tag leaves the text.
function pickProject(input: string, projects: string[]): { text: string; project?: string } {
  const tag = /(^|\s)@([\w.-]+)/.exec(input)
  if (!tag) return { text: input }
  const want = squash(tag[2] ?? '')
  const project =
    projects.find(p => squash(p) === want) ??
    projects.find(p => squash(p).startsWith(want)) ??
    projects.find(p => squash(p).includes(want))
  if (!project || want === '') return { text: input }
  return { text: input.replace(tag[0], tag[1] ?? '').replace(/\s{2,}/g, ' ').trim(), project }
}

function textOf(result: { content: { type: string }[] }): string {
  const block = result.content.find(c => c.type === 'text')
  return block && 'text' in block ? String(block.text) : ''
}

// A chat as tasks_source.py reads it: what you typed there, newest last.
type ChatSaid = { key: string; source: keyof typeof APPS; title: string; project: string; cwd?: string; url: string; at: string; sig: string; said: { at: string; text: string }[]; state?: 'running' | 'asks' | 'stopped' | 'done'; ask?: string; ended?: string; got?: { at: string; text: string }[]; asks?: { at: string; text: string; labels: string[]; next?: string }[] }

// The last task file read whole. Used when another chat is just writing it: taking a half-written
// file for an empty one would lose the list at the next change.
let lastTaskFile: TaskFile = { tasks: [], groups: {}, readTo: {}, removed: {}, done: [] }

async function readTaskFile($: EngineInterface): Promise<TaskFile> {
  try {
    const parsed = JSON.parse(await $.fs.read(tasksFile($))) as Partial<TaskFile>
    lastTaskFile = {
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      groups: parsed.groups ?? {},
      readTo: parsed.readTo ?? {},
      removed: parsed.removed ?? {},
      done: Array.isArray(parsed.done) ? parsed.done : [],
    }
  } catch {
    // Missing, or caught mid-write.
  }
  return lastTaskFile
}

async function showTasks($: EngineInterface, file: TaskFile) {
  await setIfNew($, 'tasks', file.tasks)
  await setIfNew($, 'doneTasks', file.done)
}

// Every change rereads the file first, so another chat's change is never lost.
async function changeTasks($: EngineInterface, change: (file: TaskFile) => TaskFile) {
  const next = change(await readTaskFile($))
  await save($, tasksFile($), `${JSON.stringify(next, null, 2)}\n`)
  await showTasks($, next)
}

// Puts what you typed behind each task that lacks it, looked up in the chat logs without any AI,
// so opening a task later costs nothing. Tasks whose message can't be found keep an empty text.
async function fillWords($: EngineInterface) {
  if (!(await readTaskFile($)).tasks.some(t => t.source !== 'you' && t.words === undefined)) return
  const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/tasks_source.py`, `${dataDir($)}`, '--words'], { timeoutMs: 60_000 })
  if (out.exitCode !== 0) return
  const found = JSON.parse(out.stdout) as Record<string, { words?: string; saidAt?: string }>
  await changeTasks($, f => ({
    ...f,
    tasks: f.tasks.map(t => {
      const hit = found[t.id]
      return hit && t.words === undefined ? { ...t, words: hit.words ?? '', ...(hit.saidAt ? { saidAt: hit.saidAt } : {}) } : t
    }),
  }))
}

// "@side Send the deck 12 Dec": the tag picks the project and the date is the deadline; both optional.
// Never one in use: two tasks with the same id can't be drawn.
function newId(file: TaskFile, now: number): string {
  const used = new Set([...file.tasks, ...file.done].map(t => t.id))
  let n = 0
  while (used.has(`t${now}-${n}`)) n += 1
  return `t${now}-${n}`
}

async function addTask($: EngineInterface, input: string, chosen?: string): Promise<string> {
  const now = await $.clock.now()
  const split = splitTask(input)
  const tagged = pickProject(split.title, projectsOf(panel.sessions))
  const { text, due } = parseNote(tagged.text, now)
  if (text === '') return 'Type the task first'
  const project = tagged.project ?? chosen ?? ''
  const row = latestIn(destinations(panel), project)
  await changeTasks($, f => ({
    ...f,
    tasks: [{ id: newId(f, now), title: text, project, source: 'you', at: new Date(now).toISOString(), ...(row ? { goes: goesTo(row, now) } : {}), ...(split.note ? { note: split.note } : {}), ...(due ? { due } : {}) }, ...f.tasks],
  }))
  if (!row) void sortTasks($).catch(() => undefined)
  return `Task added: ${cut(text, 60)}${row ? ` → ${cut(row.title, 40)}` : project ? ` · ${project}` : ''}${due ? ` · due ${due}` : ''}`
}

const isoDay = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Words that say what a task is about, so "Finish the grant proposal" and "Draft the grant
// platform proposal" count as the same task.
const FILLER = new Set(['the', 'and', 'for', 'with', 'into', 'from', 'that', 'this', 'your', 'our', 'all', 'new', 'its', 'about'])
function topicWords(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(w => w.length > 2 && !FILLER.has(w))
      .map(w => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w)),
  )
}
function sameTask(a: string, b: string): boolean {
  const x = topicWords(a)
  const y = topicWords(b)
  if (x.size === 0 || y.size === 0) return squash(a) === squash(b)
  let shared = 0
  for (const w of x) if (y.has(w)) shared += 1
  return shared / Math.min(x.size, y.size) >= 0.7
}

// The same message sent in two chats is one task: the one sent last stays.
function repeatsIn(file: TaskFile): Task[] {
  const last = new Map<string, string>()
  for (const t of file.tasks) if (t.words && t.words.length > 60 && (t.saidAt ?? '') > (last.get(t.words) ?? '')) last.set(t.words, t.saidAt ?? '')
  // One you edited or wrote a note on stays.
  return file.tasks.filter(t => t.words && !t.note && !t.edited && (t.saidAt ?? '') < (last.get(t.words) ?? ''))
}
// Takes tasks off and remembers the ones read from chats, so they aren't listed again.
function without(file: TaskFile, gone: Task[]): TaskFile {
  const ids = new Set(gone.map(t => t.id))
  const removed = { ...file.removed }
  for (const t of gone) if (t.group) removed[t.group] = [t.title, ...(removed[t.group] ?? []).filter(x => x !== t.title)].slice(0, 80)
  return { ...file, tasks: file.tasks.filter(t => !ids.has(t.id)), done: file.done.filter(t => !ids.has(t.id)), removed }
}
async function dropRepeats($: EngineInterface) {
  if (repeatsIn(await readTaskFile($)).length > 0) await changeTasks($, f => without(f, repeatsIn(f)))
}

// Titles a project's chats have already given: tasks on the list, finished ones and ones you removed.
// A chat's log id, from its key or from the id of a task read from it: "codex:<id>:…" gives "codex:<id>".
const chatKeyOf = (id: string) => id.split(':').slice(0, 2).join(':')
// The task's name: the first line or sentence of what you typed, or the chat's name when that says little.
function titleOf(chat: ChatSaid, text: string): string {
  const own = text.trim()
  const first = (own.split(/(?<=[.!?])\s|\n/)[0] ?? own).trim()
  const name = chat.title.replace(WAITING, '').replace(/\s*[–-]\s*(ongoing|done|review)\s*$/i, '').trim()
  // Text an app puts in front of a task it hands over says nothing either.
  const isUseful = first.split(/\s+/).length >= 5 && !/^((please )?work through this task|continue|keep going|go ahead|good job|ok(ay)?|yes|yeah)\b/i.test(first)
  return cut(isUseful ? first : name || first, 90)
}

// A deadline you named after "due", "by" or "before": a date, or a weekday (the next one).
function dueIn(text: string, now: number): string | undefined {
  for (const m of text.matchAll(/\b(?:due|by|before|deadline)\b[:\s]*(?:on\s+)?(.{3,24})/gi)) {
    const rest = m[1] ?? ''
    const day = /^(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i.exec(rest)
    if (day) {
      const at = new Date(now)
      const ahead = (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf((day[1] ?? '').toLowerCase()) - at.getDay() + 7) % 7
      at.setDate(at.getDate() + (ahead || 7))
      return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
    }
    const due = parseNote(rest, now).due
    if (due) return due
  }
  return undefined
}

// Which chat has each task you wrote, and how far it got. The logs of Claude chats are searched for the task's
// words (tasks_source.py --sent), so it counts whoever sent it. No AI.
async function findSent($: EngineInterface): Promise<Record<string, WithAi>> {
  const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/tasks_source.py`, `${dataDir($)}`, '--sent'], { timeoutMs: 60_000 })
  const found = out.exitCode === 0 ? (JSON.parse(out.stdout) as unknown) : {}
  return typeof found === 'object' && found !== null && !Array.isArray(found) ? (found as Record<string, WithAi>) : {}
}
// Writes that on the tasks. A later hand-over counts over an earlier one.
function withSent(f: TaskFile, found: Record<string, WithAi>, chats: ChatSaid[] = []): TaskFile {
  return {
    ...f,
    tasks: f.tasks.map(t => {
      if (t.source !== 'you' || t.handoff) return t
      const sentAt = t.goes?.sentAt
      const was: WithAi | undefined = t.ai ?? (sentAt ? { chat: t.goes?.picks[0]?.id ?? '', title: '', at: new Date(sentAt).toISOString(), state: 'sent' } : undefined)
      const hit = found[t.id]
      // One just sent waits for that message, give or take a minute, not an earlier one of the same task.
      const isNew = (at: string) => !was || at >= was.at || (was.state === 'sent' && (Date.parse(at) || 0) > (Date.parse(was.at) || 0) - 60_000)
      if (hit && hit.at > (t.notAi ?? '') && isNew(hit.at)) return { ...t, ai: hit }
      // The other apps' chats, and a Claude one not found yet, go by what the panel read of them.
      const words = squash(t.title).slice(0, 40)
      const since = sentAt ? sentAt - 60_000 : (Date.parse(t.at) || 0) + 60_000
      let ai = was
      for (const c of words.length < 16 && !sentAt ? [] : chats) {
        const got = [...c.said, ...(c.got ?? [])].filter(m => (Date.parse(m.at) || 0) >= since && m.at > (t.notAi ?? '') && isNew(m.at) && squash(m.text).includes(words)).pop()
        if (!got || (ai && ai.state !== 'sent' && (c.source === 'claude' || ai.state === 'finished' ? got.at <= ai.at : got.at < ai.at))) continue
        const isOver = c.state === 'done' && (c.ended === undefined || c.ended > got.at)
        ai = { chat: c.source === 'claude' ? c.url.replace(/^.*\//, '') : c.key, title: c.title, at: got.at, state: isOver ? 'finished' : c.state === 'asks' || c.state === 'stopped' ? c.state : 'working', ...(c.ended ? { ended: c.ended } : {}) }
      }
      return ai === undefined ? t : { ...t, ai }
    }),
  }
}

// Brings the list in line with the chats: work a chat finished goes to Done, work that waits on you or
// was cut off is listed. Read off the logs, so it costs nothing.
function withChats(f: TaskFile, chats: ChatSaid[], now: number): TaskFile {
  const byKey = new Map(chats.map(c => [c.key, c]))
  const stamp = new Date(now).toISOString()
  const last = (c: ChatSaid) => c.said[c.said.length - 1]
  const isOpen = (c: ChatSaid) => c.state === 'asks' || c.state === 'stopped'
  // The chat a question came from, also after it moved to a new log.
  const askedIn = (t: Task) => chats.find(c => c.asks?.some(a => a.at === t.askAt) && (c.key === chatKeyOf(t.id) || (c.url !== '' && c.url === t.url)))
  const isOver = (t: Task): boolean => {
    if (t.keep || t.mine || t.handoff) return false
    // A question is over once you answered it there, whatever else the chat did since.
    if (t.askAt) return !askedIn(t) && chats.some(c => c.key === chatKeyOf(t.id) || (c.url !== '' && c.url === t.url))
    // One you wrote is only done when you say so: a chat that finished it puts it under To check.
    if (t.source === 'you') return false
    const c = byKey.get(chatKeyOf(t.id))
    if (!c || c.state === undefined || c.state === 'running') return false
    // Answered, or you went on to something else in that chat.
    return c.state === 'done' || (t.saidAt ?? t.at) < (last(c)?.at ?? '')
  }
  const over = f.tasks.filter(isOver)
  // Being worked on right now: off the list; it comes back if the chat ends unfinished.
  const isBusy = (t: Task) => t.source !== 'you' && !t.askAt && !t.keep && !t.mine && !t.handoff && !t.note && !t.edited && byKey.get(chatKeyOf(t.id))?.state === 'running'
  // What you had typed before a question gives way to the question itself.
  const isReplaced = (t: Task) => t.why === 'asks' && !t.askAt && !t.keep && !t.note && !t.edited && (byKey.get(chatKeyOf(t.id))?.asks ?? []).some(a => a.next === undefined)
  const left = f.tasks
    .filter(t => !over.includes(t) && !isBusy(t) && !isReplaced(t))
    .map(t => {
      if (t.askAt) {
        const a = askedIn(t)?.asks?.find(x => x.at === t.askAt)
        return a?.next && !t.next ? { ...t, next: a.next } : t
      }
      const c = t.source === 'you' ? undefined : byKey.get(chatKeyOf(t.id))
      if (!c || !isOpen(c)) return t
      const { ask: _ask, ...rest } = t
      const whole = c.said.find(m => m.at === t.saidAt)?.text.trim()
      return { ...rest, chat: c.title, ...(!t.edited && whole && whole.length > (t.words ?? '').length ? { words: whole } : {}), why: c.state as 'asks' | 'stopped', ...(c.ask ? { ask: c.ask } : {}) }
    })
  const isKnown = (id: string, key: string, at: string, title: string, group: string) =>
    [...f.tasks, ...f.done].some(t => t.id === id || (t.source !== 'you' && chatKeyOf(t.id) === key && t.saidAt === at)) || (f.removed[group] ?? []).includes(title)
  const mineSince = f.readTo.mine ?? new Date(now - DAY).toISOString()
  const added: Task[] = []
  for (const c of chats) {
    const group = c.project === 'No folder' ? c.key : c.project
    const make = (m: { at: string; text: string }, more: Partial<Task>) => {
      const title = titleOf(c, m.text)
      const id = `${c.key}:${m.at}`
      if (title === '' || isKnown(id, c.key, m.at, title, group) || added.some(t => t.id === id)) return
      const due = dueIn(m.text, Date.parse(m.at) || now)
      added.push({ id, title, project: c.project, source: c.source, ...(c.url ? { url: c.url } : {}), chat: c.title, ...(c.cwd ? { cwd: c.cwd } : {}), group, at: m.at, saidAt: m.at, words: m.text.trim(), ...(due ? { due } : {}), ...more })
    }
    for (const a of c.asks ?? []) {
      if (now - (Date.parse(a.at) || 0) > (a.next === undefined ? OPEN_DAYS : ASK_DAYS) * DAY) continue
      // You ticked this chat off after it asked.
      if (f.done.some(t => t.why === 'asks' && !t.askAt && chatKeyOf(t.id) === c.key && (t.doneAt ?? '') > a.at)) continue
      // Known by its time, as the chat's log can change.
      if ([...f.tasks, ...f.done, ...added].some(t => t.askAt === a.at) || (f.removed[group] ?? []).includes(a.text)) continue
      added.push({ id: `${c.key}:ask:${a.at}`, title: a.text, project: c.project, source: c.source, ...(c.url ? { url: c.url } : {}), chat: c.title, ...(c.cwd ? { cwd: c.cwd } : {}), group, at: a.at, askAt: a.at, words: '', ...(a.labels.length > 0 ? { labels: a.labels } : {}), ...(a.next ? { next: a.next } : {}) })
    }
    const m = last(c)
    const hasAsk = c.state === 'asks' && (c.asks ?? []).some(a => a.next === undefined)
    if (m && isOpen(c) && !hasAsk && now - (Date.parse(m.at) || 0) < OPEN_DAYS * DAY) make(m, { why: c.state as 'asks' | 'stopped', ...(c.ask ? { ask: c.ask } : {}) })
    for (const x of c.said) if (x.at > mineSince && MINE.test(x.text) && !TODO_LINE.test(x.text)) make(x, { mine: true })
  }
  const newest = chats.reduce((max, c) => ((last(c)?.at ?? '') > max ? (last(c)?.at ?? '') : max), mineSince)
  return {
    ...f,
    tasks: [...added, ...left],
    done: [...over.map(t => ({ ...t, doneAt: stamp, auto: true as const })), ...f.done].slice(0, 200),
    readTo: { ...f.readTo, mine: newest },
  }
}

// Reads your chats for unfinished work, one chat at a time doing the reading. No AI is asked.
async function readTasks($: EngineInterface) {
  if (readingTasks) return
  readingTasks = true
  const lock = `${dataDir($)}/tasks.lock`
  let claimed = false
  try {
    const now = await $.clock.now()
    await fillWords($).catch(() => undefined)
    await dropRepeats($)
    const start = await readTaskFile($)
    await showTasks($, start)
    let chats: ChatSaid[]
    try {
      const out = await $.process.run(
        ['python3', '-I', `${$.plugin.root}/scripts/tasks_source.py`, `${dataDir($)}`, String(TASK_DAYS), '--antigravity', '--claim'],
        { timeoutMs: 300_000 },
      )
      if (out.exitCode !== 0) {
        if (panel.tasksNote !== '') await setIfNew($, 'tasksNote', cut(out.stderr.trim().split('\n').pop() || 'Could not read your chats', 80))
        return
      }
      const parsed = JSON.parse(out.stdout) as ChatSaid[] | 'busy'
      // Another chat is reading them; its tasks show on the next look.
      if (parsed === 'busy' || !Array.isArray(parsed)) return
      claimed = true
      chats = parsed
    } catch (err) {
      if (panel.tasksNote !== '') await setIfNew($, 'tasksNote', cut(err instanceof Error ? err.message : String(err), 80))
      return
    }
    const inApps = chats.filter(c => c.source === 'antigravity' || c.source === 'chatgpt')
    await share($, 'appChats', inApps.map(c => ({ id: c.key, title: c.title, project: c.project, at: c.at, ...(c.cwd ? { cwd: c.cwd } : {}) })))
    const found = await findSent($).catch(() => ({}))
    await changeTasks($, f => withChats(withSent(f, found, chats), SHOW_QUESTIONS ? chats : chats.map(c => ({ ...c, asks: [] })), now))
    await fillWords($).catch(() => undefined)
    await dropRepeats($)
    await share($, 'tasksNote', '')
  } finally {
    if (claimed) await $.process.run(['rm', '-f', lock]).catch(() => undefined)
    readingTasks = false
  }
}

// The plan limits the app's usage card shows.
// The limits that stop a chat: the 5-hour one and the weekly one for all models.
const fullest = (windows: UsageWindow[]) => Math.max(0, ...windows.filter(w => /^5|^weekly · all/i.test(w.label)).map(w => w.percentUsed))

async function readCodexUsed($: EngineInterface) {
  const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/tasks_source.py`, `${dataDir($)}`, '--codex-used'], { timeoutMs: 30_000 })
  const used = out.exitCode === 0 ? (JSON.parse(out.stdout) as unknown) : null
  await share($, 'codexUsed', typeof used === 'number' ? used : -1)
}

// A note you wrote for a Claude chat that no chat has yet.
const isReady = (t: Task) => t.source === 'you' && !t.handoff && !t.ai && !t.goes?.sentAt && t.goes?.kind === 'sure' && appOf(t.goes.picks[0]?.id ?? 'codex:') === 'claude'

// Notices when the limit is used up and when it has reset; then the notes that waited are offered. Nothing is sent.
async function noteCredits($: EngineInterface, windows: UsageWindow[]) {
  const was = ((await readView($)) ?? panel.view).credits ?? ''
  const full = fullest(windows)
  if (full >= OUT_AT) {
    if (was !== 'out') await changeView($, () => ({ credits: 'out' }))
  } else if (was === 'out' && full < SWITCH_AT) {
    const ready = (await readTaskFile($)).tasks.filter(isReady).length
    await changeView($, () => ({ credits: ready > 0 ? 'back' : '' }))
    if (ready > 0) $.ui.toast(`Credits are back: ${ready} note${ready === 1 ? '' : 's'} ready to send`)
  }
}

async function readUsage($: EngineInterface): Promise<boolean> {
  try {
    const result = await $.mcp.call('ccd_session_mgmt', 'get_usage', {})
    if (result.isError) {
      await setIfNew($, 'usageNote', cut(textOf(result), 80))
      return false
    }
    const parsed = JSON.parse(textOf(result)) as { plan?: { status?: string; windows?: UsageWindow[] } }
    if (parsed.plan?.status !== 'ok') {
      await setIfNew($, 'usageNote', `usage ${parsed.plan?.status ?? 'unknown'}`)
      return false
    }
    await setIfNew($, 'usageNote', '')
    await share($, 'usage',
      (parsed.plan.windows ?? []).map(w => ({ label: w.label, percentUsed: w.percentUsed, resetsIn: w.resetsIn })),
    )
    if ((parsed.plan.windows ?? []).length > 0) await noteCredits($, parsed.plan.windows ?? [])
    if (fullest(parsed.plan.windows ?? []) >= SWITCH_AT) await readCodexUsed($).catch(() => undefined)
    return true
  } catch (err) {
    await setIfNew($, 'usageNote', cut(err instanceof Error ? err.message : String(err), 80))
    return false
  }
}

// When a chat began to need you: when it asked a question you haven't answered, or since the app marks it as
// waiting for your OK or answer. Its title doesn't count: one keeps saying "waiting" long after you replied.
const needsSince = (r: SessionRow, asks: Record<string, Ask>): number | undefined =>
  asks[r.id]?.at ?? (r.mark === 'needs_input' ? r.lastActivityAt : undefined)

// Reads the chats' open questions from their logs (tasks_source.py --needs). No AI.
async function readAsks($: EngineInterface) {
  try {
    const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/tasks_source.py`, `${dataDir($)}`, '--needs'], { timeoutMs: 60_000 })
    const found = out.exitCode === 0 ? (JSON.parse(out.stdout) as unknown) : undefined
    if (typeof found === 'object' && found !== null && !Array.isArray(found)) await share($, 'asks', found as Record<string, Ask>)
  } catch {
    // Keep the last ones.
  }
}

// Due dates from the course outlines, read by the mod's script.
async function readComing($: EngineInterface) {
  try {
    const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/coming_up.py`], { timeoutMs: 60_000 })
    if (out.exitCode !== 0) return
    const parsed = JSON.parse(out.stdout) as unknown
    if (Array.isArray(parsed)) await share($, 'coming', parsed as Due[])
  } catch {
    // Keep the last list.
  }
}

// Opens the panel at the width you last left it.
async function openPane($: EngineInterface) {
  const saved = Number(await $.fs.read(sharedFile($, 'columns')).catch(() => '0')) || (await $.store.get('columns'))
  const columns = typeof saved === 'number' && saved >= 24 ? saved : DEFAULT_COLUMNS
  return $.ui.open({ id: PANE, title: TITLE, columns })
}

async function readPrompts($: EngineInterface): Promise<string[]> {
  try {
    const parsed = JSON.parse(await $.fs.read(promptsFile($))) as unknown
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return []
  }
}

async function changePrompts($: EngineInterface, change: (list: string[]) => string[]) {
  const next = change(await readPrompts($))
  await setIfNew($, 'prompts', next)
  await save($, promptsFile($), `${JSON.stringify(next, null, 2)}\n`)
}

async function readMyLinks($: EngineInterface): Promise<LinkRow[]> {
  try {
    const parsed = JSON.parse(await $.fs.read(myLinksFile($))) as unknown
    return Array.isArray(parsed) ? (parsed as LinkRow[]) : []
  } catch {
    return []
  }
}

// "https://x.y/z Title words" or "Title words https://x.y/z"; no title uses the address.
async function addMyLink($: EngineInterface, input: string) {
  const url = /https?:\/\/\S+/.exec(input)?.[0]
  if (!url) {
    $.ui.toast('Paste a link starting with http')
    return
  }
  const title = input.replace(url, '').trim() || url.replace(/^https?:\/\//, '').replace(/\/$/, '')
  const now = await $.clock.now()
  const mine = [{ kind: 'site' as const, title, url, at: new Date(now).toISOString(), mine: true }, ...(await readMyLinks($)).filter(l => l.url !== url)]
  await save($, myLinksFile($), `${JSON.stringify(mine, null, 2)}\n`)
  // Adding one you had ticked off or hidden brings it back.
  await changeView($, v => ({ hiddenLinks: v.hiddenLinks.filter(u => u !== url), doneItems: v.doneItems.filter(d => d.key !== url) }))
  await $.state.set(addingLink, false)
  await readLinks($, false)
}

// Everything you worked on in the past month, newest first: artifacts, local servers,
// GitHub Pages and repo homepages, Hugging Face Spaces, and links you added.
async function readLinks($: EngineInterface, scan = true) {
  const now = await $.clock.now()
  const since = now - LINK_DAYS * DAY
  const rows: LinkRow[] = []
  const before = panel.links
  let scanned: Set<string> | undefined
  // What a read that failed found last time, so links don't come and go.
  const keep = (isOne: (l: LinkRow) => boolean) => rows.push(...before.filter(l => !l.mine && isOne(l)))
  const isArtifact = (l: LinkRow) => l.kind === 'artifact'
  try {
    const result = await $.mcp.call('claude-artifacts', 'list_artifacts', { limit: 200 })
    if (result.isError) keep(isArtifact)
    else {
      const parsed = JSON.parse(textOf(result)) as {
        artifacts?: { title?: string; url?: string; updated_at?: string; last_opened_by_you?: string; rel?: string; type_title?: string }[]
      }
      for (const a of parsed.artifacts ?? []) {
        if (!a.url) continue
        const times = [a.updated_at, a.last_opened_by_you].filter(Boolean).map(t => Date.parse(String(t)))
        const at = times.length > 0 ? new Date(Math.max(...times)).toISOString() : ''
        if (at === '' || Date.parse(at) < since) continue
        rows.push({ kind: 'artifact', title: a.title || 'Untitled', url: a.url, at, detail: a.type_title ?? (a.rel === 'shared' ? 'shared' : 'page') })
      }
    }
  } catch {
    keep(isArtifact)
  }
  if (scan) {
    try {
      // The first run reads a month of chats; later runs only read chats that changed.
      const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/links.py`, `${dataDir($)}`], {
        timeoutMs: 600_000,
      })
      if (out.exitCode === 0) {
        rows.push(...(JSON.parse(out.stdout) as LinkRow[]))
        scanned = new Set(rows.map(l => l.url.toLowerCase()))
      }
      else keep(l => !isArtifact(l))
    } catch {
      keep(l => !isArtifact(l))
    }
  } else keep(l => !isArtifact(l))
  rows.push(...(await readMyLinks($)))
  rows.push(...(await readCaught($)).filter(l => {
    // The chats' logs have it by the next read; one they don't confirm isn't kept.
    const at = Date.parse(l.at) || 0
    return at >= since && (!scanned || scanned.has(l.url.toLowerCase()) || now - at < 60 * 60_000)
  }))
  const byUrl = new Map<string, LinkRow>()
  for (const row of rows) {
    const known = byUrl.get(row.url)
    if (!known || (Date.parse(row.at) || 0) > (Date.parse(known.at) || 0)) byUrl.set(row.url, { ...known, ...row, mine: row.mine || known?.mine })
  }
  const merged = [...byUrl.values()].sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
  if (merged.length > 0) await share($, 'links', latestOnly(merged))
}

// Local pages running right now. A stopped server, or one with no page to open, isn't listed.
async function readLocal($: EngineInterface) {
  try {
    const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/links.py`, `${dataDir($)}`, '--local'], { timeoutMs: 30_000 })
    if (out.exitCode !== 0) return
    const rows = JSON.parse(out.stdout) as LinkRow[]
    const before = panel.links
    const next = [...before.filter(l => l.kind !== 'localhost'), ...rows.filter(l => l.kind === 'localhost')]
    await share($, 'links', next.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0)))
  } catch {
    // Keep the last ones.
  }
}

type Owners = { github?: string; huggingface?: string; chatgpt?: string; ignore_chats?: string[] }

async function readOwners($: EngineInterface): Promise<Owners> {
  try {
    return JSON.parse(await $.fs.read(linksConfigFile($))) as Owners
  } catch {
    return {}
  }
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function prettySlug(slug: string): string {
  const small: Record<string, string> = { ai: 'AI', ml: 'ML', llm: 'LLM', gpu: 'GPU', phd: 'PhD', hvac: 'HVAC', ui: 'UI', api: 'API' }
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map(w => small[w.toLowerCase()] ?? `${w[0]?.toUpperCase() ?? ''}${w.slice(1)}`)
    .join(' ')
}

// Anyone can have a site on these hosts, so one counts only right after what a finished deploy prints.
const DEPLOYED =
  /(?:deployment complete|take a peek over at|aliased:?|production:|website url:|production url:|hosting url:|published to|deployed to)[^"]{0,80}?https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)?\.(?:vercel\.app|netlify\.app|pages\.dev|workers\.dev|web\.app|fly\.dev|onrender\.com|surge\.sh))/gi
// Text naming this many of your links is a list someone printed, not work on one.
const LISTING = 4

// Of links with the same name only the latest shows: another version, or a copy on another host.
function latestOnly(rows: LinkRow[]): LinkRow[] {
  const seen = new Set<string>()
  return rows.filter(l => {
    const name = squash(l.title.replace(/[\s_-]+(?:v\d{1,3}|copy|final|\(\d{1,2}\))$/i, ''))
    if (l.mine || l.kind === 'localhost' || name === '' || name === 'untitled') return true
    if (seen.has(name)) return false
    seen.add(name)
    return true
  })
}

// Your links in a piece of text: Pages, Spaces and ChatGPT sites always; deploy hosts only
// when the command deployed. Local servers are checked live instead, see readLocal.
function linksIn(text: string, owners: Owners, opts: { deploy: boolean }): LinkRow[] {
  const found = new Map<string, LinkRow>()
  const put = (kind: LinkRow['kind'], url: string, title: string) => {
    if (!found.has(url)) found.set(url, { kind, title, url, at: '' })
  }
  if (owners.github) {
    for (const m of text.matchAll(new RegExp(`https?://${escape(owners.github)}\\.github\\.io/([A-Za-z0-9_-]+)`, 'gi'))) {
      put('pages', `https://${owners.github.toLowerCase()}.github.io/${m[1]}/`, m[1] ?? 'Pages site')
    }
  }
  if (owners.huggingface) {
    for (const m of text.matchAll(new RegExp(`https?://huggingface\\.co/spaces/${escape(owners.huggingface)}/([A-Za-z0-9_-]+)`, 'gi'))) {
      put('space', `https://huggingface.co/spaces/${owners.huggingface}/${m[1]}/`, m[1] ?? 'Space')
    }
  }
  if (owners.chatgpt) {
    for (const m of text.matchAll(new RegExp(`https?://([a-z0-9-]+)\\.${escape(owners.chatgpt)}\\.chatgpt\\.site`, 'gi'))) {
      put('chatgpt', `https://${(m[1] ?? '').toLowerCase()}.${owners.chatgpt}.chatgpt.site/`, prettySlug(m[1] ?? 'site'))
    }
  }
  if (opts.deploy) {
    for (const m of text.matchAll(DEPLOYED)) {
      put('site', `https://${(m[1] ?? '').toLowerCase()}/`, prettySlug((m[1] ?? 'site').split('.')[0] ?? 'site'))
    }
  }
  return [...found.values()]
}

async function readCaught($: EngineInterface): Promise<LinkRow[]> {
  try {
    const parsed = JSON.parse(await $.fs.read(caughtFile($))) as unknown
    // Local servers saved by older versions are left out: they may have stopped since.
    return Array.isArray(parsed) ? (parsed as LinkRow[]).filter(l => l.kind !== 'localhost') : []
  } catch {
    return []
  }
}

// The project this chat belongs to: its row in the chat list, else its folder's name.
async function sessionProject($: EngineInterface): Promise<{ project: string; cwd: string }> {
  const cwd = await $.session.cwd()
  const id = await $.session.id()
  const rows = panel.sessions
  const row = rows.find(r => r.id === id || r.id === `local_${id}`)
  if (row && row.project !== 'No folder') return { project: row.project, cwd }
  if (cwd === '' || cwd.includes(SCRATCH)) return { project: 'No folder', cwd }
  return { project: cwd.split('/').filter(Boolean).pop() ?? 'No folder', cwd }
}

// Saves links seen in a chat, so the Links section has them on its next refresh.
async function catchLinks($: EngineInterface, text: string, opts: { deploy: boolean }) {
  if (!/https?:\/\//.test(text)) return
  const owners = await readOwners($)
  if (owners.ignore_chats?.includes(await $.session.id())) return
  const { project } = await sessionProject($)
  const seen = linksIn(text, owners, opts)
  if (seen.length === 0 || seen.length >= LISTING) return
  const at = new Date(await $.clock.now()).toISOString()
  const before = await readCaught($)
  const urls = new Set(seen.map(l => l.url))
  const next = [...seen.map(l => ({ ...l, at, detail: project })), ...before.filter(l => !urls.has(l.url))].slice(0, 200)
  await save($, caughtFile($), `${JSON.stringify(next, null, 2)}\n`)
  await mergeLinks($, next)
}

// Adds links to the list in the panel, newest first, one row per address.
async function mergeLinks($: EngineInterface, extra: LinkRow[]) {
  const before = panel.links
  const since = (await $.clock.now()) - LINK_DAYS * DAY
  const byUrl = new Map<string, LinkRow>()
  for (const row of [...before, ...extra.filter(l => (Date.parse(l.at) || 0) >= since)]) {
    const known = byUrl.get(row.url)
    if (!known) byUrl.set(row.url, row)
    else if ((Date.parse(row.at) || 0) > (Date.parse(known.at) || 0)) byUrl.set(row.url, { ...known, at: row.at })
  }
  const merged = [...byUrl.values()].sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
  if (merged.length > 0) await share($, 'links', latestOnly(merged))
}

// What a new chat in a project should know: tasks due soon, open tasks, the
// handoff's next step, other chats there waiting on you, and course deadlines.
async function projectBrief($: EngineInterface): Promise<string> {
  const { project, cwd } = await sessionProject($)
  const now = await $.clock.now()
  const daysTo = (due?: string) => calendarDays(due, now)
  const when = (days: number) => (days < 0 ? `overdue by ${-days} day${days === -1 ? '' : 's'}` : days === 0 ? 'due today' : days === 1 ? 'due tomorrow' : `due in ${days} days`)
  // Ones another chat has are left out, so they aren't done twice.
  const allTasks = (await readTaskFile($)).tasks.filter(t => !t.ai)
  const soonTasks = allTasks.filter(t => {
    const d = daysTo(t.due)
    return d !== undefined && d <= SOON_DAYS && (t.project === project || t.project === '')
  })
  const tasksHere = project === 'No folder' ? [] : allTasks.filter(t => t.project === project && !soonTasks.includes(t)).slice(0, 5)
  let next = ''
  if (cwd !== '' && !cwd.includes(SCRATCH)) {
    try {
      const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/handoffs.py`, cwd], { timeoutMs: 10_000 })
      next = (JSON.parse(out.stdout) as Record<string, Handoff>)[cwd]?.next ?? ''
    } catch {
      next = ''
    }
  }
  const rows = panel.sessions
  const id = await $.session.id()
  const waitingHere = rows
    .filter(r => r.project === project && project !== 'No folder' && r.id !== id && r.id !== `local_${id}` && needsSince(r, panel.asks) !== undefined)
    .slice(0, 3)
  const savedComing = panel.coming
  const courses = savedComing.filter(d => {
    const days = daysTo(d.due)
    return days !== undefined && days >= 0 && days <= SOON_DAYS
  })
  const lines: string[] = []
  if (soonTasks.length > 0) lines.push('Due soon:', ...soonTasks.map(t => `- ${cut(t.title, 150)} (${when(daysTo(t.due) ?? 0)}, ${t.due})`))
  if (courses.length > 0) lines.push('Course deadlines:', ...courses.map(d => `- ${d.title} · ${d.course} (${when(daysTo(d.due) ?? 0)}, ${d.due})`))
  if (next !== '') lines.push(`Next step from this project's HANDOFF.md: ${next}`)
  if (tasksHere.length > 0) lines.push(`Open tasks in ${project}:`, ...tasksHere.map(t => `- ${cut(t.title, 150)}${t.due ? ` (due ${t.due})` : ''}`))
  if (waitingHere.length > 0) lines.push(`Other chats in ${project} waiting on the user:`, ...waitingHere.map(r => `- ${r.title}`))
  if (lines.length === 0) return ''
  return [
    `From the user's Helper panel${project !== 'No folder' ? ` for the ${project} project` : ''}. Mention anything due within ${SOON_DAYS} days early in your reply, in one short line, and bring up the rest only when it matters to what the user asks. Don't act on these unless the user asks.`,
    ...lines,
  ].join('\n')
}

async function readCodex($: EngineInterface) {
  try {
    const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/codex_chats.py`, String(CODEX_DAYS)], { timeoutMs: 60_000 })
    if (out.exitCode !== 0) return
    const parsed = JSON.parse(out.stdout) as unknown
    if (Array.isArray(parsed)) await share($, 'codex', parsed as CodexChat[])
  } catch {
    // Keep the last list.
  }
}

// The next step from HANDOFF.md in each project folder you have chats in.
async function readHandoffs($: EngineInterface) {
  const rows = panel.sessions
  const codexRows = panel.codex
  const dirs = [...new Set([...rows.map(r => r.cwd ?? ''), ...codexRows.map(c => c.cwd)].filter(d => d !== '' && !d.includes(SCRATCH) && !d.includes('/.codex/')))]
  if (dirs.length === 0) return
  try {
    const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/handoffs.py`, ...dirs], { timeoutMs: 30_000 })
    if (out.exitCode === 0) await share($, 'handoffs', JSON.parse(out.stdout) as Record<string, Handoff>)
  } catch {
    // Keep the last ones.
  }
}

async function readRecent($: EngineInterface) {
  try {
    const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/recent_files.py`, String(FILES_READ), `${dataDir($)}`], { timeoutMs: 120_000 })
    if (out.exitCode !== 0) return
    const parsed = JSON.parse(out.stdout) as unknown
    if (Array.isArray(parsed)) await share($, 'recent', parsed as RecentFile[])
  } catch {
    // Keep the last list.
  }
}

// The lines under an "Action items" (or "Next steps", "To-do") heading in a summary.
function actionItems(note: string): string[] {
  const lines = note.split('\n')
  const items: string[] = []
  let inside = false
  for (const raw of lines) {
    const line = raw.trim()
    const heading = /^(#+\s*|\*\*)?\s*(action items?|next steps?|to-?dos?|tasks|follow[- ]ups?)\b/i.test(line.replace(/[*#:]/g, ' ').trim())
    if (heading && line.length < 60) {
      inside = true
      continue
    }
    if (inside && /^#+\s|^\*\*[^*]+\*\*:?$/.test(line)) inside = false
    if (inside && /^([-*•]|\d+[.)]|\[ \])\s+/.test(line)) {
      const text = line.replace(/^([-*•]|\d+[.)]|\[ \])\s+/, '').replace(/[*_`]/g, '').trim()
      if (text !== '') items.push(text)
    }
  }
  return items
}

// What you typed in ChatGPT, read off its window (its saved chats are encrypted). Something new
// is looked at for tasks right away rather than at the next 20-minute read.
async function readChatGPT($: EngineInterface) {
  const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/chatgpt_chats.py`, `${dataDir($)}`], { timeoutMs: 280_000 })
  if (out.exitCode !== 0) return
  const { new: added = 0 } = JSON.parse(out.stdout || '{}') as { new?: number }
  if (added > 0) {
    await $.fs.write(sharedFile($, 'last-tasks'), '0')
    await runJob($, 'tasks')
  }
}

// Action items from your recent Plaud recordings.
async function readPlaud($: EngineInterface): Promise<boolean> {
  // Once any chat has read Plaud, its section stays; until then this says why it is hidden.
  const failed = async (why: string) => {
    if (panel.plaudNote !== '') await setIfNew($, 'plaudNote', why)
    return false
  }
  try {
    const now = await $.clock.now()
    const from = new Date(now - PLAUD_DAYS * DAY).toISOString().slice(0, 10)
    const listed = await $.mcp.call('plaud', 'list_files', { date_from: from, page_size: 10 })
    const text = textOf(listed)
    if (listed.isError) {
      return failed(
        /AUTH_REQUIRED/i.test(text)
          ? 'Plaud: signed out. Ask Claude to sign you in to Plaud.'
          : /UNSUPPORTED|PERMISSION_DENIED|no longer available|not enabled/i.test(text)
            ? "Plaud isn't letting apps list recordings on your account yet."
            : cut(`Plaud: ${text}`, 80),
      )
    }
    const parsed = JSON.parse(text) as unknown
    const found = (Array.isArray(parsed) ? parsed : ((parsed as Record<string, unknown>).files ?? (parsed as Record<string, unknown>).data ?? (parsed as Record<string, unknown>).items ?? [])) as Record<string, unknown>[]
    const items: PlaudItem[] = []
    for (const file of found.slice(0, 5)) {
      const id = String(file.id ?? file.file_id ?? '')
      if (id === '') continue
      const name = String(file.filename ?? file.name ?? file.title ?? 'Recording')
      const note = await $.mcp.call('plaud', 'get_note', { file_id: id })
      if (note.isError) continue
      actionItems(textOf(note)).forEach((item, i) => items.push({ key: `${id}:${i}`, text: item, recording: name }))
    }
    await share($, 'plaud', items)
    await share($, 'plaudNote', '')
    return true
  } catch (err) {
    return failed(cut(`Plaud: ${err instanceof Error ? err.message : String(err)}`, 80))
  }
}

// This chat's own row: the app's chat list always leaves out the chat that asks for it.
async function readSelf($: EngineInterface): Promise<Raw | undefined> {
  try {
    const result = await $.mcp.call('ccd_session_mgmt', 'get_session', { session_id: 'self' })
    const raw = result.isError ? undefined : (JSON.parse(textOf(result)) as Raw)
    if (!raw?.sessionId) return undefined
    await $.state.set(here, raw.sessionId)
    return raw
  } catch {
    return undefined
  }
}

async function readChats($: EngineInterface): Promise<boolean> {
  try {
    const result = await $.mcp.call('ccd_session_mgmt', 'list_sessions', { limit: 100 })
    const text = textOf(result) || '[]'
    if (result.isError) throw new Error(text)
    const self = await readSelf($)
    const rows: SessionRow[] = [...(JSON.parse(text) as Raw[]), ...(self ? [self] : [])].map(raw => ({
      id: raw.sessionId,
      title: raw.title || 'Untitled',
      project: projectOf(raw),
      isRunning: raw.isRunning === true,
      lastActivityAt: raw.lastActivityAt ? Date.parse(raw.lastActivityAt) : 0,
      link: raw.link,
      // The mark on its row in the app's own list; left out while the app can't say.
      ...(raw.state === 'unread' || raw.state === 'needs_input' ? { mark: raw.state } : raw.state === 'working' && raw.isRunning !== true ? { mark: 'background' as const } : {}),
      ...(raw.cwd && !raw.cwd.includes(SCRATCH) ? { cwd: raw.cwd } : {}),
    }))
    // The same 100 whichever chat reads them.
    await share($, 'sessions', rows.sort((a, b) => b.lastActivityAt - a.lastActivityAt).slice(0, 100))
    await setIfNew($, 'error', '')
    await readAsks($)
    return true
  } catch (err) {
    if (panel.sessions.length === 0) await setIfNew($, 'error', err instanceof Error ? err.message : String(err))
    return false
  }
}

// Everything the panels read by themselves, and how often.
const EVERY = {
  chats: POLL_MS,
  usage: USAGE_MS,
  tasks: TASKS_MS,
  coming: DUE_MS,
  recent: EXTRAS_MS,
  links: EXTRAS_MS,
  codex: EXTRAS_MS,
  local: LOCAL_MS,
  handoffs: LOCAL_MS,
  plaud: PLAUD_MS,
  chatgpt: CHATGPT_MS,
  sort: SORT_MS,
}
type Job = keyof typeof EVERY
const JOBS = Object.keys(EVERY) as Job[]

async function runJob($: EngineInterface, job: Job) {
  if (!(await isMyTurn($, job, EVERY[job]).catch(() => false))) return
  let isRead = true
  try {
    if (job === 'chats') isRead = await readChats($)
    if (job === 'usage') isRead = await readUsage($)
    if (job === 'tasks') await readTasks($)
    if (job === 'coming') await readComing($)
    if (job === 'recent') await readRecent($)
    if (job === 'links') await readLinks($)
    if (job === 'codex') await readCodex($)
    if (job === 'local') await readLocal($)
    if (job === 'handoffs') await readHandoffs($)
    if (job === 'plaud') isRead = await readPlaud($)
    if (job === 'chatgpt') await readChatGPT($)
    if (job === 'sort') await sortTasks($)
  } catch {
    isRead = false
  }
  // Couldn't read it here (a background run lacks the app's tools): the turn goes to the next chat.
  if (!isRead) await $.fs.write(sharedFile($, `last-${job}`), '0').catch(() => undefined)
}

// The last change by any chat that this panel has taken over.
let seenChange = ''

// Looks whether another chat's panel read or changed anything.
async function watchShared($: EngineInterface) {
  const change = await $.fs.read(sharedFile($, 'changed')).catch(() => '')
  if (change === seenChange) return
  seenChange = change
  await loadShared($)
}

async function startPanel($: EngineInterface) {
  seenChange = await $.fs.read(sharedFile($, 'changed')).catch(() => '')
  // Filled in before it opens, so sections don't pop in one by one.
  await loadShared($).catch(() => undefined)
  await openPane($)
  await moveNotes($).catch(() => undefined)
  await readSelf($)
  await runJob($, 'chats')
  for (const job of JOBS) if (job !== 'chats') void runJob($, job)
}

async function tick($: EngineInterface) {
  await setIfNew($, 'minute', Math.floor((await $.clock.now()) / 60_000))
  await readAsks($)
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

// Pulls a date out of a typed note: "2026-11-22", "22 Nov", "Nov 22" or "22/11".
// Returns the note without it; a day already past this year means next year.
function parseNote(input: string, now: number): { text: string; due?: string } {
  const pad = (n: number) => String(n).padStart(2, '0')
  const build = (month: number, day: number) => {
    const today = new Date(now)
    let year = today.getFullYear()
    if (new Date(year, month, day, 23, 59).getTime() < now) year += 1
    return `${year}-${pad(month + 1)}-${pad(day)}`
  }
  const tidy = (text: string) => text.replace(/(?:\s*(?:,|-|–|\bdue|\bby|\bon))+\s*$/i, '').trim()
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(input)
  if (iso) return { text: tidy(input.replace(iso[0], '')), due: iso[0] }
  const month = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?'
  const dayFirst = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${month}`, 'i').exec(input)
  const monthFirst = new RegExp(`\\b${month}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i').exec(input)
  const slash = /\b(\d{1,2})\/(\d{1,2})\b/.exec(input)
  const found = dayFirst
    ? { m: MONTHS.indexOf((dayFirst[2] ?? '').toLowerCase()), d: Number(dayFirst[1]), raw: dayFirst[0] }
    : monthFirst
      ? { m: MONTHS.indexOf((monthFirst[1] ?? '').toLowerCase()), d: Number(monthFirst[2]), raw: monthFirst[0] }
      : slash
        ? { m: Number(slash[2]) - 1, d: Number(slash[1]), raw: slash[0] }
        : undefined
  if (!found || found.m < 0 || found.m > 11 || found.d < 1 || found.d > 31) return { text: input.trim() }
  return { text: tidy(input.replace(found.raw, '')), due: build(found.m, found.d) }
}



// Whole calendar days from today to a YYYY-MM-DD date: 0 today, 1 tomorrow, -1 yesterday.
function calendarDays(due: string | undefined, now: number): number | undefined {
  if (!due) return undefined
  const today = new Date(now)
  const [y, m, d] = due.split('-').map(Number)
  if (!y || !m || !d) return undefined
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / DAY)
}

function cut(text: string, room: number): string {
  return room <= 1 ? '' : text.length > room ? `${text.slice(0, room - 1)}…` : text
}

function ago(ms: number, now: number): string {
  const s = Math.max(0, Math.round((now - ms) / 1000))
  if (s < 60) return 'now'
  if (s < 3600) return `${Math.round(s / 60)}m`
  if (s < 86_400) return `${Math.round(s / 3600)}h`
  return `${Math.round(s / 86_400)}d`
}

export const register: Register = on => {
  let timers: { cancel: () => void }[] = []
  // This panel's width when it was last drawn.
  let drawnColumns = 0

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'yo', description: 'Open the Helper panel' })
    await $.command.register({
      name: 'note',
      description: 'Add a task to the Helper panel',
      argumentHint: 'task, with a date like 30 Nov',
    })
    // The timers start once the panel is filled, so the first reads come in order.
    void startPanel($)
      .catch(() => undefined)
      .then(() => {
        for (const timer of timers) timer.cancel()
        timers = [
          ...JOBS.map(job => $.clock.every(EVERY[job], () => void runJob($, job))),
          $.clock.every(WATCH_MS, () => void watchShared($).catch(() => undefined)),
          $.clock.every(POLL_MS, () => void tick($).catch(() => undefined)),
        ]
      })

    return next(e)
  })

  on('command.run', { command: 'yo' }, async $ => {
    await loadShared($)
    await openPane($)
    await readChats($)
    void readTasks($).catch(() => undefined)

    return { text: 'Helper opened.' }
  })

  on('command.run', { command: 'note' }, async ($, e) => {
    const text = await addTask($, e.args)
    $.ui.toast(text)

    return { text }
  })

  // Deploys: their links go to Links as they happen. A dev server starting is looked up at once.
  on('tool.call', async ($, e, next) => {
    const result = await next(e)
    try {
      const input = JSON.stringify(e)
      const output = 'text' in result && typeof result.text === 'string' ? result.text : ''
      void catchLinks($, output, { deploy: DEPLOYS.test(input) }).catch(() => undefined)
      if (SERVES.test(input)) void readLocal($)
    } catch {
      // Never stand in a tool's way.
    }
    return result
  })

  // A link named in a reply counts as worked on.
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (typeof e.answer === 'string' && e.answer !== '') {
      void catchLinks($, e.answer, { deploy: false }).catch(() => undefined)
    }
    return result
  })

  // Chats already told about deadlines today, so a reminder comes once a day.
  const toldOn = new Map<string, string>()

  // New chats hear about their project's deadlines, handoff and open tasks.
  on('prompt.context', async ($, e, next) => {
    try {
      const brief = await projectBrief($)
      if (brief !== '') {
        toldOn.set(await $.session.id(), new Date(await $.clock.now()).toDateString())
        return await next({ ...e, blocks: [...e.blocks, { name: 'helperPanel', text: brief }] })
      }
    } catch {
      // Start the chat without it.
    }
    return next(e)
  })

  // "todo:" lines you type become tasks in this chat's project; a message of only
  // todo lines stops there. A chat open for days hears about its deadlines once a day.
  on('prompt.submit', async ($, e, next) => {
    // No origin at all is read as yours, as the engine reads it.
    if (e.command || e.isMeta || !YOURS.has((e.origin as { kind?: string } | undefined)?.kind ?? 'composer')) return next(e)
    const context: string[] = []
    try {
      const lines = e.text.split('\n')
      const todos = lines.map(l => TODO_LINE.exec(l)?.[1]?.trim() ?? '').filter(t => t !== '')
      if (todos.length > 0) {
        const { project } = await sessionProject($)
        const added: string[] = []
        for (const todo of todos) added.push(await addTask($, todo, project === 'No folder' ? undefined : project))
        $.ui.toast(added.length === 1 ? (added[0] ?? 'Added') : `Added ${added.length} tasks`)
        const rest = lines.filter(l => !TODO_LINE.test(l)).join('\n').trim()
        if (rest === '') return { drop: `📝 ${added.join(' · ')} (Helper tasks)` }
        context.push(`The user saved these lines as tasks in their Helper panel, no action needed: ${todos.join('; ')}`)
        e = { ...e, text: rest }
      }
      const id = await $.session.id()
      const today = new Date(await $.clock.now()).toDateString()
      if (toldOn.get(id) !== today) {
        toldOn.set(id, today)
        const brief = await projectBrief($)
        if (/^Due soon:|^Course deadlines:/m.test(brief)) context.push(brief)
      }
    } catch {
      // Send the message as typed.
    }
    return next(context.length > 0 ? { ...e, context: [...(e.context ?? []), ...context] } : e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const table = $.ui.resolve(e)
    const { Box, Text, Button } = table
    // Not every surface draws a text field; there /note stands in for it.
    const Input = 'Input' in table ? table.Input : undefined
    const Svg = 'Svg' in table ? table.Svg : undefined
    const { value: p = EMPTY } = await $.state.get(panelState)
    const all = p.sessions
    const problem = p.error
    const { folded: foldedList, taskFolds: foldedGroups, archive: archived, hiddenLinks, plaudTaken: taken, doneItems } = p.view
    const { value: myId = '' } = await $.state.get(here)
    const { value: addBox = '' } = await $.state.get(addingTask)
    const windows = p.usage
    const whyNoUsage = p.usageNote
    const askMap = p.asks
    const dues = p.coming
    const { value: chosenProject = '' } = await $.state.get(newProject)
    const plaudItems = p.plaud
    const whyNoPlaud = p.plaudNote
    // Links and files ticked off or taken off; a file goes by its path.
    const offList = new Set([...hiddenLinks, ...doneItems.map(d => d.key)])
    const files = p.recent.filter(f => !offList.has(f.path))
    const allLinks = p.links
    const { value: isAddingLink = false } = await $.state.get(addingLink)
    // Ports get reused, so hiding a local page hides that page, not whatever runs there next.
    const hideKey = (l: LinkRow) => (l.kind === 'localhost' ? `${l.url} ${l.title}` : l.url)
    const linkRows = allLinks.filter(l => !offList.has(hideKey(l)))
    const taskList = p.tasks
    const whyNoTasks = p.tasksNote
    const { value: openTaskId = '' } = await $.state.get(openTask)
    const finished = p.doneTasks
    const codexFull = p.codexUsed
    const { value: moving = '' } = await $.state.get(movingTask)
    const promptList = p.prompts
    const { value: isAddingPrompt = false } = await $.state.get(addingPrompt)
    const { value: armed = false } = await $.state.get(tidyArmed)
    const { value: clearing = false } = await $.state.get(clearArmed)
    const { value: goingId = '' } = await $.state.get(goingTask)
    const { value: fixingId = '' } = await $.state.get(fixingTask)
    const { value: againId = '' } = await $.state.get(againTask)
    const { value: findingId = '' } = await $.state.get(goingBusy)
    const chats = destinations(p)
    const codexChats = p.codex
    const handoffMap = p.handoffs
    const now = await $.clock.now()
    const hasRail = e.surface === 'desktop' && e.props.placement === 'dock' && (e.props.bodyColumns ?? 0) >= 36
    const cols = Math.max(24, (e.props.bodyColumns ?? 40) - (hasRail ? RAIL : 0))
    // Remember the docked width when you drag it, so the next open matches it. Only then: a panel
    // still open at an older width must not bring that one back.
    if (e.props.placement === 'dock' && e.props.bodyColumns) {
      if (drawnColumns !== 0 && drawnColumns !== e.props.bodyColumns) await $.fs.write(sharedFile($, 'columns'), String(e.props.bodyColumns))
      drawnColumns = e.props.bodyColumns
    }

    // These start folded: being in the list opens them instead.
    const FOLDED_FIRST = new Set(['linksMore', 'filesMore', 'allDone', 'doneMore'])
    const isFolded = (id: string) => (FOLDED_FIRST.has(id) || id.startsWith('tasksMore:') ? !foldedList.includes(id) : foldedList.includes(id))
    const flip = (names: string[], name: string) => (names.includes(name) ? names.filter(n => n !== name) : [...names, name].slice(-100))
    const fold = (id: string) => changeView($, v => ({ folded: flip(v.folded, id) }))
    const header = (id: string, title: string, color: string, count: number) => (
      // Colour sits outside the Button: the desktop draws a Button's text in its own colour.
      <Box key={`head:${id}`}>
        <Text color={color}>● </Text>
        <Button key={`fold:${id}`} plain onPress={() => fold(id)}>
          {`${isFolded(id) ? '▸' : '▾'} ${title}`}
        </Button>
        {count >= 0 && <Text dimColor> {count}</Text>}
      </Box>
    )
    const gap = (key: string) => <Text key={key}> </Text>

    const openSession = async (row: SessionRow) => {
      const app = appOf(row.id)
      if (row.link) await $.process.run(['open', row.link])
      else if (app === 'antigravity') await $.process.run(OPEN_ANTIGRAVITY)
      else if (app === 'chatgpt') await $.process.run(OPEN_CHATGPT)
    }
    // Takes a chat off the list until it asks something new.
    const dismiss = async (row: SessionRow) => {
      const entry = { key: `chat:${row.id}`, label: `${row.title} · ${row.project}`, at: await $.clock.now() }
      await changeView($, v => ({ archive: [entry, ...v.archive.filter(a => a.key !== entry.key)].slice(0, 100) }))
    }
    // The app won't message the chat it is asked from; this one gets the text directly, once it is idle.
    const sendTo = async (row: SessionRow, text: string): Promise<boolean> => {
      if (row.id === myId) {
        void $.prompt.submit({ text, asUser: true }).catch(() => $.ui.toast("Couldn't send"))
        return true
      }
      const result = await $.mcp.call('ccd_session_mgmt', 'send_message', { session_id: row.id, message: text })
      if (result.isError) $.ui.toast(`Couldn't send: ${cut(textOf(result), 60)}`)
      return !result.isError
    }
    const reply = async (row: SessionRow, text: string) => {
      if (text.trim() === '') return
      if (await sendTo(row, text.trim())) {
        $.ui.toast(`Sent to ${cut(row.title, 40)}`)
        // In that chat it looks like another chat's message, which doesn't count as your answer, so it is ticked off here.
        await dismiss(row)
      }
      void readChats($)
    }
    const clearedAt = new Map(archived.map(a => [a.key, a.at]))
    const shown = all.filter(r => (clearedAt.get(`chat:${r.id}`) ?? -1) < r.lastActivityAt)
    // Needs you: until you answer, or tick it off; ticked off, it comes back only with a new question.
    const sinceOf = (r: SessionRow) => needsSince(r, askMap) ?? 0
    const waiting = all.filter(r => sinceOf(r) > (clearedAt.get(`chat:${r.id}`) ?? 0)).sort((a, b) => sinceOf(b) - sinceOf(a))
    const asksOf = (r: SessionRow): string[] => {
      const ask = askMap[r.id]
      return ask?.list?.length ? ask.list : [ask?.text || 'Waiting for your OK or answer. Open it to see.']
    }
    const needing = new Set(waiting.map(r => r.id))
    // By name: by activity they would keep swapping places.
    // Chats at work, and after them those whose reply is over but with something still running in the background.
    const inBackground = (r: SessionRow) => r.mark === 'background' && !r.isRunning
    const working = [...shown.filter(r => r.isRunning), ...all.filter(inBackground)]
      .filter(r => !needing.has(r.id))
      .sort((a, b) => Number(inBackground(a)) - Number(inBackground(b)) || a.title.localeCompare(b.title))

    // Projects with Claude chats first, then Codex-only ones.
    const projects = [
      ...projectsOf(all),
      ...[...new Set(codexChats.map(c => c.project))].filter(p => p !== 'No folder' && !all.some(r => r.project === p)),
    ]
    // The folder a project lives in, from its latest Claude chat or else its latest Codex chat.
    const projectDir = (project: string) =>
      all.filter(r => r.project === project && r.cwd).sort((a, b) => b.lastActivityAt - a.lastActivityAt)[0]?.cwd ??
      codexChats.find(c => c.project === project && c.cwd)?.cwd
    const handoffOf = (project?: string) => {
      const dir = project ? projectDir(project) : undefined
      return dir ? handoffMap[dir] : undefined
    }
    const copy = async (text: string, what: string) => {
      await $.process.run(['pbcopy'], { stdin: text })
      $.ui.toast(`${what} copied`)
    }
    // For picking a project up from its HANDOFF.md in any app.
    const handoffPrompt = (project?: string) => {
      const dir = project ? projectDir(project) : undefined
      const h = handoffOf(project)
      return [
        `Continue the ${project || 'current'} project${dir ? ` (folder: ${dir})` : ''}.`,
        h ? `Read HANDOFF.md there first; it has the objective, what's done and what's open.` : '',
        h?.next ? `Next step from the handoff: ${h.next}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    }
    const daysLeft = (due?: string) => calendarDays(due, now)
    const upcoming = dues.filter(d => {
      const days = daysLeft(d.due)
      return days !== undefined && days >= 0 && days <= DUE_AHEAD_DAYS
    })

    // The project's most recent chat.
    const latestChat = (project: string) =>
      all.filter(r => r.project === project).sort((a, b) => b.lastActivityAt - a.lastActivityAt)[0]
    const chatRow = (row: SessionRow, color: string, key: string, canDismiss: boolean) => (
      <Box key={`${key}:${row.id}`}>
        <Text color={color}>{inBackground(row) ? '○ ' : '● '}</Text>
        <Box flexGrow={1} flexShrink={1} overflow="hidden">
          <Button key={`${key}:open:${row.id}`} plain onPress={() => openSession(row)}>
            {cut(row.title, cols - 14)}
          </Button>
        </Box>
        <Text dimColor> {ago(row.lastActivityAt, now)}</Text>
        {canDismiss && (
          <Button key={`${key}:ok:${row.id}`} plain dimColor onPress={() => dismiss(row)}>
            {' ✓'}
          </Button>
        )}
      </Box>
    )

    // The project picked for new tasks; one that has no chats any more falls back to none.
    const addProject = chosenProject !== '' && projects.includes(chosenProject) ? chosenProject : ''
    const chooseAddProject = async (p: string) => {
      await $.state.set(newProject, p)
      await $.state.set(addingTask, 'open')
    }
    // Adds it and closes the box, as Links does; Enter on an empty box only closes it.
    const saveNewTask = async (text: string) => {
      await $.state.set(addingTask, '')
      if (text.trim() !== '') $.ui.toast(await addTask($, text, addProject || undefined))
    }
    const takePlaud = async (item: PlaudItem, asTask: boolean) => {
      if (asTask) await addTask($, item.text)
      await changeView($, v => ({ plaudTaken: [item.key, ...v.plaudTaken].slice(0, 300) }))
    }
    // Chats titled "… – done" and quiet for 3 days, ready to archive. Not the one you are in: the
    // app keeps that open.
    const stale = all.filter(r => r.id !== myId && !r.isRunning && !inBackground(r) && /[–-]\s*done\s*$/i.test(r.title) && now - r.lastActivityAt > TIDY_MS)
    const tidy = async () => {
      if (!armed) {
        await $.state.set(tidyArmed, true)
        return
      }
      await $.state.set(tidyArmed, false)
      let moved = 0
      for (const row of stale) {
        const result = await $.mcp.call('ccd_session_mgmt', 'archive_session', { session_id: row.id, reason: 'Tidied from the Helper panel' })
        if (!result.isError) moved += 1
      }
      $.ui.toast(`Archived ${moved} done chat${moved === 1 ? '' : 's'}`)
      void readChats($)
    }

    // Paste: whatever you copied becomes a task, in the project picked above.
    const pasteTask = async () => {
      const out = await $.process.run(['pbpaste'])
      const text = out.stdout.trim()
      if (text === '') {
        $.ui.toast('Nothing copied to paste')
        return
      }
      await saveNewTask(text)
    }

    const sendPrompt = async (row: SessionRow, text: string) => {
      if (await sendTo(row, text)) $.ui.toast(`Sent "${cut(text, 24)}" to ${cut(row.title, 30)}`)
      void readChats($)
    }
    // Asks the chat to write HANDOFF.md, and adds a task for picking the project up elsewhere.
    const handoffChat = async (row: SessionRow) => {
      if (!(await sendTo(row, HANDOFF_PROMPT))) return
      const project = row.project !== 'No folder' ? row.project : ''
      const stamp = await $.clock.now()
      await changeTasks($, f =>
        f.tasks.some(t => t.handoff && t.project === project)
          ? f
          : { ...f, tasks: [{ id: newId(f, stamp), title: `Pick up ${project || row.title} from HANDOFF.md`, project, source: 'you', at: new Date(stamp).toISOString(), handoff: true }, ...f.tasks] },
      )
      $.ui.toast('Asked for HANDOFF.md · task added to pick it up')
      void readChats($)
    }
    const promptChips = (row: SessionRow) => (
      <Box key={`qp:${row.id}`} paddingLeft={2} flexWrap="wrap" columnGap={2}>
        <Button key={`qp:handoff:${row.id}`} plain onPress={() => handoffChat(row)}>
          {'⇄ Handoff'}
        </Button>
        {promptList.map((p, i) => (
          <Box key={`qpbox:${row.id}:${i}`}>
            <Button key={`qp:send:${row.id}:${i}`} plain onPress={() => sendPrompt(row, p)}>
              {cut(p.replace(/[.?!].*$/, ''), 22)}
            </Button>
            {isAddingPrompt && (
              <Button key={`qp:del:${row.id}:${i}`} plain dimColor onPress={() => changePrompts($, l => l.filter((_, j) => j !== i))}>
                {' ✕'}
              </Button>
            )}
          </Box>
        ))}
        <Button key={`qp:edit:${row.id}`} plain dimColor onPress={() => $.state.set(addingPrompt, !isAddingPrompt)}>
          {isAddingPrompt ? 'done' : '＋'}
        </Button>
      </Box>
    )
    const LINK_LOOK: Record<LinkRow['kind'], [string, string]> = {
      artifact: ['◆', 'magenta'],
      localhost: ['▶', 'green'],
      pages: ['◎', 'blue'],
      space: ['◈', 'yellow'],
      site: ['↗', 'cyan'],
      chatgpt: ['✦', 'green'],
    }
    // ✕ takes a link or file off for good, from its own list or from Done.
    const hideItem = async (key: string, url: string) => {
      await changeView($, v => ({
        hiddenLinks: [key, ...v.hiddenLinks.filter(u => u !== key)].slice(0, 300),
        doneItems: v.doneItems.filter(d => d.key !== key),
      }))
      // A link you added yourself is removed from your list too.
      const mine = await readMyLinks($)
      if (mine.some(m => m.url === url)) {
        await save($, myLinksFile($), `${JSON.stringify(mine.filter(m => m.url !== url), null, 2)}\n`)
      }
    }
    const hideLink = async (l: LinkRow) => {
      await hideItem(hideKey(l), l.url)
      await share($, 'links', allLinks.filter(x => x.url !== l.url))
    }
    // ✓ moves a link or file to Done; ↩ there puts it back.
    const finishItem = async (item: Omit<DoneItem, 'at'>) => {
      const at = new Date(await $.clock.now()).toISOString()
      await changeView($, v => ({ doneItems: [{ ...item, at }, ...v.doneItems.filter(d => d.key !== item.key)].slice(0, 300) }))
    }
    const reopenItem = (key: string) => changeView($, v => ({ doneItems: v.doneItems.filter(d => d.key !== key) }))
    const linkLine = (l: LinkRow) => (
      <Box key={`link:${l.url}`}>
        <Text color={LINK_LOOK[l.kind][1]}>{`${LINK_LOOK[l.kind][0]} `}</Text>
        <Box flexGrow={1} flexShrink={1} overflow="hidden">
          <Button key={`link:open:${l.url}`} plain onPress={() => $.process.run(['open', l.url])}>
            {cut(`${l.title}${l.kind === 'localhost' ? ' (on this Mac)' : ''}`, cols - 14)}
          </Button>
        </Box>
        <Text dimColor> {l.at ? ago(Date.parse(l.at), now) : ''}</Text>
        <Button key={`link:done:${l.url}`} plain dimColor onPress={() => finishItem({ kind: 'link', key: hideKey(l), title: l.title, url: l.url })}>
          {' ✓'}
        </Button>
        <Button key={`link:hide:${l.url}`} plain dimColor onPress={() => hideLink(l)}>
          {' ✕'}
        </Button>
      </Box>
    )

    // Tasks: deadlines first, soonest first, then the newest.
    const openTasks = [...taskList].sort(
      (a, b) => (daysLeft(a.due) ?? 9999) - (daysLeft(b.due) ?? 9999) || (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0),
    )
    // ✕ takes a task off; one read from chats is remembered so it isn't listed again.
    const removeTask = (t: Task) => changeTasks($, f => without(f, [t]))
    // ✓ keeps a task in the Done list; ↩ there puts it back.
    const finishTask = async (t: Task) => {
      const doneAt = new Date(await $.clock.now()).toISOString()
      await changeTasks($, f => ({
        ...f,
        tasks: f.tasks.filter(x => x.id !== t.id),
        done: [{ ...t, doneAt }, ...f.done.filter(x => x.id !== t.id)].slice(0, 200),
      }))
    }
    const reopenTask = (t: Task) =>
      changeTasks($, f => {
        const { doneAt: _done, auto, ...rest } = t
        // One that went there by itself stays on the list now, whatever its chat says.
        return { ...f, tasks: [{ ...rest, ...(auto ? { keep: true as const } : {}) }, ...f.tasks.filter(x => x.id !== t.id)], done: f.done.filter(x => x.id !== t.id) }
      })
    // Done, at the bottom: tasks, links and files together, the latest first.
    type DoneRow = { key: string; title: string; from: string; at: string; open?: string; undo: () => Promise<unknown>; drop: () => Promise<unknown> }
    const doneRows: DoneRow[] = [
      ...finished.map(t => ({ key: t.id, title: t.title, from: t.auto ? ' finished' : '', at: t.doneAt ?? '', undo: () => reopenTask(t), drop: () => removeTask(t) })),
      ...doneItems.map(d => ({ key: d.key, title: d.title, from: d.kind === 'link' ? ' link' : ' file', at: d.at, open: d.url, undo: () => reopenItem(d.key), drop: () => hideItem(d.key, d.url) })),
    ].sort((a, b) => b.at.localeCompare(a.at))
    // Empties Done in one go, the same as ✕ on each: nothing in it is listed again.
    const clearDone = async () => {
      await $.state.set(clearArmed, false)
      const ids = new Set(finished.map(t => t.id))
      if (ids.size > 0) await changeTasks($, f => without(f, f.done.filter(t => ids.has(t.id))))
      if (doneItems.length > 0) {
        const keys = new Set(doneItems.map(d => d.key))
        const urls = new Set(doneItems.map(d => d.url))
        await changeView($, v => ({
          hiddenLinks: [...keys, ...v.hiddenLinks.filter(u => !keys.has(u))].slice(0, 300),
          doneItems: v.doneItems.filter(d => !keys.has(d.key)),
        }))
        const mine = await readMyLinks($)
        if (mine.some(m => urls.has(m.url))) await save($, myLinksFile($), `${JSON.stringify(mine.filter(m => !urls.has(m.url)), null, 2)}\n`)
      }
    }
    const doneLine = (d: DoneRow) => {
      const day = d.at ? new Date(d.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''
      const title = cut(d.title, cols - 9 - day.length - d.from.length)
      const { open } = d
      return (
        <Box key={`done:${d.key}`}>
          <Text color="green">{'✓ '}</Text>
          <Box flexGrow={1} flexShrink={1} overflow="hidden">
            {open ? (
              <Button key={`done:open:${d.key}`} plain dimColor onPress={() => $.process.run(['open', open])}>
                {title}
              </Button>
            ) : (
              <Text dimColor>{title}</Text>
            )}
          </Box>
          <Text dimColor>{`${d.from} ${day}`}</Text>
          <Button key={`done:undo:${d.key}`} plain dimColor onPress={() => d.undo()}>
            {' ↩'}
          </Button>
          <Button key={`done:del:${d.key}`} plain dimColor onPress={() => d.drop()}>
            {' ✕'}
          </Button>
        </Box>
      )
    }
    // The whole task, once: what you typed, or the title when that is all there is or you changed it.
    const fullText = (t: Task): string => {
      const words = (t.words ?? '').trim()
      if (words === '' || t.handoff) return t.title
      if (!t.edited || squash(words).includes(squash(t.title))) return words
      return `${t.title}\n\n${words}`
    }
    // What is sent or copied: that text, its deadline, and your note on it.
    const taskText = (t: Task) => [t.handoff ? handoffPrompt(t.project) : `${fullText(t)}${t.due ? ` (due ${t.due})` : ''}`, t.note].filter(Boolean).join('\n\n')
    const setNote = (t: Task, note: string) =>
      changeTasks($, f => ({
        ...f,
        tasks: f.tasks.map(x => {
          if (x.id !== t.id) return x
          const { note: _old, ...rest } = x
          return note.trim() === '' ? rest : { ...rest, note: note.trim() }
        }),
      }))
    const addNote = async (t: Task, text: string) => {
      if (text.trim() === '') return $.ui.toast('Type the note first')
      drafts.delete(t.id)
      await setNote(t, `${t.note ? `${t.note}\n` : ''}${text.trim()}`)
    }
    // Sends it to the project's most recent chat, instead of a new one.
    // The other apps take no messages from outside, so there the text is copied and the chat opened;
    // Antigravity and ChatGPT open without one, so you are told which to choose.
    const setAi = (t: Task, ai: WithAi) => changeTasks($, f => ({ ...f, tasks: f.tasks.map(x => (x.id === t.id ? { ...x, ai } : x)) }))
    // Looked up right before sending. A task a chat already has goes out again only on a second press.
    const maySend = async (t: Task): Promise<boolean> => {
      const found = await findSent($).catch(() => ({}))
      await changeTasks($, f => withSent(f, found))
      const ai = (await readTaskFile($)).tasks.find(x => x.id === t.id)?.ai
      if (!ai || againId === t.id) {
        await $.state.set(againTask, '')
        return true
      }
      await $.state.set(againTask, t.id)
      $.ui.toast(`Already with ${cut(aiTitle(ai), 40)}. Press again to send it all once more`)
      return false
    }
    const sendTask = async (t: Task, chat: SessionRow) => {
      if (answering.has(t.id)) return
      answering.add(t.id)
      try {
        if (await maySend(t)) await sendNow(t, chat)
      } finally {
        answering.delete(t.id)
      }
    }
    const sendNow = async (t: Task, chat: SessionRow) => {
      const app = appOf(chat.id)
      const at = await $.clock.now()
      if (app !== 'claude') {
        // A line with the chat and folder goes along where the chat can't be opened for you.
        const about = app === 'codex' ? '' : `\n\n(Chat: “${chat.title}”${chat.cwd ? `, folder: ${chat.cwd}` : ''})`
        await $.process.run(['pbcopy'], { stdin: `${taskText(t)}${about}` })
        await openSession(chat)
        $.ui.toast(app === 'codex' ? 'Copied. Press ⌘V in the Codex chat' : `Copied. Open “${cut(chat.title, 40)}” in ${APPS[app]}, then ⌘V`)
      } else {
        if (!(await sendTo(chat, taskText(t)))) return
        $.ui.toast(`Sent to ${cut(chat.title, 40)}`)
        void readChats($)
      }
      await setGoes(t, { ...(t.goes ?? goesTo(chat, at)), sentAt: at })
      await setAi(t, { chat: chat.id, title: chat.title, at: new Date(at).toISOString(), state: 'sent' })
      if (t.goes?.by === 'auto') await logRoute($, asRoute(t, t.goes), 'right')
    }
    const aiTitle = (ai: WithAi) => chats.find(r => r.id === ai.chat)?.title ?? (ai.title || 'a chat')
    // What isn't right goes to the chat that did it, and nothing else, so the work isn't done over.
    const sendFix = async (t: Task, chat: SessionRow, wrong: string) => {
      if (wrong.trim() === '' || answering.has(t.id)) return
      answering.add(t.id)
      try {
        const at = await $.clock.now()
        const text = `About “${t.title}”, which you did earlier: this isn't right yet.\n\n${wrong.trim()}\n\nOnly fix this; don't redo the rest.`
        if (appOf(chat.id) === 'claude') {
          if (!(await sendTo(chat, text))) return
          $.ui.toast(`Sent to ${cut(chat.title, 40)}`)
        } else {
          await $.process.run(['pbcopy'], { stdin: text })
          await openSession(chat)
          $.ui.toast(`Copied. Paste it with ⌘V in “${cut(chat.title, 40)}”`)
        }
        await $.state.set(fixingTask, '')
        await setAi(t, { chat: chat.id, title: chat.title, at: new Date(at).toISOString(), state: 'sent' })
        void readChats($)
      } finally {
        answering.delete(t.id)
      }
    }
    // Your word on it, for a chat that reworded the task or only mentioned it.
    const markSent = async (t: Task, chat?: SessionRow) =>
      setAi(t, { chat: chat?.id ?? '', title: chat?.title ?? '', at: new Date(await $.clock.now()).toISOString(), state: 'finished' })
    const markUnsent = async (t: Task) => {
      const notAi = new Date(await $.clock.now()).toISOString()
      await changeTasks($, f => ({
        ...f,
        tasks: f.tasks.map(x => {
          if (x.id !== t.id) return x
          const { ai: _ai, goes, ...rest } = x
          const { sentAt: _sent, ...left } = goes ?? { kind: 'unsure' as const, picks: [], by: 'auto' as const, at: 0 }
          return { ...rest, notAi, ...(goes ? { goes: left } : {}) }
        }),
      }))
    }
    // Sends a chat's waiting notes as one message, to do in that order; gives back how many went. Read again
    // first, so none goes twice and one you just moved to another chat doesn't go here.
    const sendGroup = async (chat: SessionRow, ids: string[]): Promise<number> => {
      const found = await findSent($).catch(() => ({}))
      await changeTasks($, f => withSent(f, found))
      const list = (await readTaskFile($)).tasks.filter(t => ids.includes(t.id) && isReady(t) && t.goes?.picks[0]?.id === chat.id)
      if (list.length === 0) return 0
      const at = await $.clock.now()
      const text = list.length === 1 ? list.map(taskText).join('') : `${list.length} tasks for this chat. Do them one after the other, in this order, and finish one before you start the next:\n\n${list.map((t, i) => `${i + 1}. ${taskText(t)}`).join('\n\n')}`
      if (!(await sendTo(chat, text))) return 0
      const ai: WithAi = { chat: chat.id, title: chat.title, at: new Date(at).toISOString(), state: 'sent' }
      const sent = new Set(list.map(t => t.id))
      await changeTasks($, f => ({ ...f, tasks: f.tasks.map(t => (sent.has(t.id) && t.goes ? { ...t, ai, goes: { ...t.goes, sentAt: at } } : t)) }))
      for (const t of list) if (t.goes?.by === 'auto') await logRoute($, asRoute(t, t.goes), 'right')
      return list.length
    }
    // One chat's notes, or every chat's: each chat gets one message, and one that fails doesn't stop the rest.
    const sendNotes = async (groups: { chat: SessionRow; notes: Task[] }[]) => {
      if (sendingNotes) return
      sendingNotes = true
      try {
        // What you typed in an open task and didn't save yet goes along.
        for (const t of groups.flatMap(g => g.notes)) if (drafts.has(t.id)) await keep(t)
        const went: { chat: SessionRow; count: number }[] = []
        for (const g of groups) {
          const count = await sendGroup(g.chat, g.notes.map(t => t.id)).catch(() => 0)
          if (count > 0) went.push({ chat: g.chat, count })
        }
        const count = went.reduce((sum, w) => sum + w.count, 0)
        const missed = groups.reduce((sum, g) => sum + g.notes.length, 0) - count
        const to = went.length === 1 ? cut(went[0]?.chat.title ?? '', 40) : `${went.length} chats`
        $.ui.toast([count > 0 ? `${count} task${count === 1 ? '' : 's'} sent to ${to}` : '', missed > 0 ? `${missed} not sent: refused, or a chat already has ${missed === 1 ? 'it' : 'them'}` : ''].filter(Boolean).join(' · '))
        if (count === 0) return
        if (!(await readTaskFile($)).tasks.some(isReady)) await changeView($, () => ({ credits: '' }))
        void readChats($)
      } finally {
        sendingNotes = false
      }
    }
    // Opens a task's chat. For a question you wrote past, what you wrote is copied too: the app can't be
    // sent to one message, but finding that text lands right under the question.
    const goToChat = async (t: Task, chat: SessionRow) => {
      const line = t.askAt ? (t.next ?? '').split('\n')[0]?.trim() ?? '' : ''
      const find = line.length > 50 ? line.slice(0, 50).replace(/\s+\S*$/, '') : line
      if (find !== '') await $.process.run(['pbcopy'], { stdin: find })
      await openSession(chat)
      const app = appOf(chat.id)
      const where = app === 'antigravity' || app === 'chatgpt' ? `Open “${cut(chat.title, 30)}”. ` : ''
      if (find !== '') $.ui.toast(`${where}Press ⌘F, then ⌘V: the question is just above`)
      else if (where !== '') $.ui.toast(where.trim())
    }
    // Answers a question in its own chat; the question goes along, as the chat may have moved on since.
    const answerAsk = async (t: Task, chat: SessionRow, answer: string) => {
      if (answer.trim() === '' || answering.has(t.id)) return
      answering.add(t.id)
      try {
        if (!(await sendTo(chat, `You asked earlier: “${t.title}”\n\nMy answer: ${answer.trim()}`))) return
        $.ui.toast(`Answered in ${cut(chat.title, 40)}`)
        // Off Needs you too, if this was the only question open there.
        if ((askMap[chat.id]?.list?.length ?? 1) <= 1) await dismiss(chat)
        await finishTask(t)
        void readChats($)
      } finally {
        answering.delete(t.id)
      }
    }
    const setGoes = (t: Task, goes: Goes) => changeTasks($, f => ({ ...f, tasks: f.tasks.map(x => (x.id === t.id ? { ...x, goes } : x)) }))
    const asRoute = (t: Task, g: Goes): Route => ({ text: t.title, kind: g.kind, picks: g.picks, project: t.project, at: g.at, ...(g.newChat ? { newChat: g.newChat } : {}) })
    // Your pick: a chat, a new chat or just a reminder. It is remembered for similar tasks.
    const pickGoes = async (t: Task, to: SessionRow | 'new' | 'reminder') => {
      const at = await $.clock.now()
      await $.state.set(goingTask, '')
      await setGoes(t, typeof to === 'string' ? { kind: to, picks: [], by: 'you', at } : goesTo(to, at))
      const was: Goes = t.goes ?? { kind: 'unsure', picks: [], by: 'auto', at }
      await logRoute($, asRoute(t, was), 'wrong', typeof to === 'string' ? to : to.title, typeof to === 'string' ? undefined : to.id)
    }
    const findGoes = async (t: Task, hint: string) => {
      await $.state.set(goingTask, '')
      await $.state.set(goingBusy, t.id)
      try {
        await sortTasks($, [t.id], hint.trim())
      } catch {
        $.ui.toast("Couldn't find the chat. Try again?")
      } finally {
        await $.state.set(goingBusy, '')
      }
    }
    // The chat a task was read from, also when it is too old to be among the recent ones.
    const ownChat = (t: Task): SessionRow | undefined =>
      t.source === 'you' || t.handoff || !t.chat
        ? undefined
        : { id: t.source === 'claude' ? (t.url ?? '').replace(/^.*\//, '') : chatKeyOf(t.id), title: t.chat, project: t.project || 'No folder', isRunning: false, lastActivityAt: Date.parse(t.at) || 0, link: t.url ?? '', ...(t.cwd ? { cwd: t.cwd } : {}) }
    // The chat a task goes to: the one found or picked, else the chat it came from, else its project's latest.
    // Once a chat has it, that chat, unless you picked another since.
    const aiChat = (t: Task): SessionRow | undefined =>
      t.ai && t.ai.chat !== '' && !(t.goes?.by === 'you' && t.goes.at >= (Date.parse(t.ai.at) || 0))
        ? (chats.find(r => r.id === t.ai?.chat) ?? { id: t.ai.chat, title: t.ai.title || 'its chat', project: 'No folder', isRunning: false, lastActivityAt: 0, ...(appOf(t.ai.chat) === 'claude' ? { link: `claude://claude.ai/epitaxy/${t.ai.chat}` } : {}) })
        : undefined
    const chatFor = (t: Task): SessionRow | undefined =>
      aiChat(t) ??
      (t.goes
        ? t.goes.kind === 'sure'
          ? chats.find(r => r.id === t.goes?.picks[0]?.id)
          : undefined
        : (chats.find(r => (t.url !== undefined && r.link === t.url) || (t.source !== 'you' && r.id === chatKeyOf(t.id))) ?? ownChat(t) ?? latestIn(chats, t.project)))
    // A chat with its app and folder; a long title is cut so that the folder still shows.
    const chatLine = (row: SessionRow, width: number): string => {
      const app = appOf(row.id)
      const tail = `${app === 'claude' ? '' : ` (${APPS[app]})`}${row.project === 'No folder' ? '' : ` · ${cut(row.project, 18)}`}`
      return `${cut(row.title, Math.max(8, width - tail.length))}${tail}`
    }
    // The same without its folder, for where the project is already named.
    const nameIn = (row: SessionRow, width: number) => chatLine({ ...row, project: 'No folder' }, width)
    const goesLine = (t: Task): string => {
      const row = chatFor(t)
      if (row) return chatLine(row, cols - 7)
      if (t.goes?.kind === 'reminder') return 'just a reminder'
      if (t.goes?.kind === 'new') return `new chat${t.goes.newChat ? `: ${t.goes.newChat}` : ''}`
      if (t.goes) return 'not sure, tap to pick a chat'
      return t.source === 'you' ? 'finding the chat…' : ''
    }
    // Opens a new chat with the task's text filled in; you press send. Antigravity's links can't
    // carry text, so there it is copied first.
    const takeTask = async (t: Task, place: (typeof PLACES)[number]) =>
      (await maySend(t)) && openIn(place, taskText(t), (t.project && t.project !== 'No folder' ? projectDir(t.project) : undefined) ?? t.cwd)
    // Carries this chat on elsewhere. The note is put together from the chat's log, with no AI, so
    // it works when Claude has nothing left.
    const switchTo = async (place: (typeof PLACES)[number]) => {
      const id = await $.session.id()
      const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/tasks_source.py`, `${dataDir($)}`, `--switch=${id}`], { timeoutMs: 60_000 })
      const note = out.exitCode === 0 ? (JSON.parse(out.stdout) as { text: string; folder: string }) : undefined
      if (!note?.text) $.ui.toast(note ? 'Nothing to carry on in this chat yet' : "Couldn't read this chat")
      else await openIn(place, note.text, note.folder || undefined)
    }
    const openIn = async (place: (typeof PLACES)[number], text: string, dir?: string) => {
      const q = encodeURIComponent(text)
      const folder = dir ? encodeURIComponent(dir) : ''
      if (place.id === 'antigravity') await $.process.run(['pbcopy'], { stdin: text })
      const out = await $.process.run(
        place.id === 'claude'
          ? ['open', `claude://code/new?q=${q}${folder && `&folder=${folder}`}`]
          : place.id === 'codex'
            ? ['open', `codex://threads/new?prompt=${q}${folder && `&path=${folder}`}`]
            : OPEN_ANTIGRAVITY,
      )
      if (out.exitCode !== 0) $.ui.toast(`Couldn't open ${place.name}`)
      else if (place.id === 'antigravity') $.ui.toast('Copied. Press ⌘V in Antigravity')
    }
    // What an open task's box holds: all of its text, with the deadline on the first line and your note under it.
    const firstLine = (t: Task) => `${t.title}${t.due ? ` ${t.due}` : ''}`
    const hasWords = (t: Task) => (t.words ?? '').trim() !== ''
    const boxText = (t: Task) => [hasWords(t) ? fullText(t) : firstLine(t), t.note].filter(Boolean).join('\n')
    // Saves what is typed in the box and gives the task back as it is now. One read from your chats
    // remembers its old title, so the next read doesn't list that again. An emptied box changes nothing.
    const keep = async (t: Task): Promise<Task> => {
      const input = drafts.get(t.id)
      drafts.delete(t.id)
      if (input === undefined || input.trim() === '' || input.trim() === boxText(t).trim()) return t
      const split = splitTask(input)
      // A long message from a chat is kept word for word; so is a first line left alone, even with a date in it.
      const isSame = (t.words ?? '').trim().length > 120 || split.title === splitTask(boxText(t)).title
      const tagged = isSame ? undefined : pickProject(split.title, projects)
      const { text, due } = tagged ? parseNote(tagged.text, now) : { text: hasWords(t) ? split.title : t.title, due: t.due }
      if (text === '') return t
      const { due: _due, note: _note, ...rest } = t
      const next: Task = { ...rest, title: text, edited: true as const, project: tagged?.project ?? t.project, ...(hasWords(t) ? { words: '' } : {}), ...(split.note ? { note: split.note } : {}), ...(due ? { due } : {}) }
      await changeTasks($, f => ({
        ...f,
        ...(t.group && text !== t.title ? { removed: { ...f.removed, [t.group]: [t.title, ...(f.removed[t.group] ?? []).filter(x => x !== t.title)].slice(0, 80) } } : {}),
        tasks: f.tasks.map(x => (x.id === t.id ? { ...next, ...(x.goes ? { goes: x.goes } : {}), ...(x.ai ? { ai: x.ai } : {}) } : x)),
      }))
      return next
    }
    // Opens or closes a task; what was typed in the one that was open is saved.
    const toggleTask = async (t: Task) => {
      const was = openTasks.find(x => x.id === openTaskId)
      if (was && !was.askAt && !was.handoff) await keep(was)
      await $.state.set(goingTask, '')
      await $.state.set(movingTask, '')
      await $.state.set(againTask, '')
      await $.state.set(openTask, openTaskId === t.id ? '' : t.id)
    }
    // Tasks sit under their project, the one with the nearest deadline or newest task first.
    // One without a project sits under the project of the chat it goes to.
    const projectName = (t: Task) => {
      const name = t.project || chatFor(t)?.project || ''
      return name !== '' && name !== 'No folder' ? name : 'Other'
    }
    const byProject = (list: Task[]) => {
      const groups = new Map<string, Task[]>()
      for (const t of list) groups.set(projectName(t), [...(groups.get(projectName(t)) ?? []), t])
      return groups
    }
    // The ones you wrote come first and are always all shown; work left open in chats sits under them.
    // Once a chat has one, it moves out of there, so it isn't sent twice: with it, or finished and yours to check.
    const written = openTasks.filter(t => t.source === 'you' && !t.ai)
    const toCheck = openTasks.filter(t => t.ai?.state === 'finished').sort((a, b) => (b.ai?.ended ?? b.ai?.at ?? '').localeCompare(a.ai?.ended ?? a.ai?.at ?? ''))
    const withAi = openTasks.filter(t => t.ai && t.ai.state !== 'finished')
    const fromChats = openTasks.filter(t => t.source !== 'you' && !t.askAt)
    // Questions chats asked that you never answered, the latest first.
    const missed = openTasks.filter(t => t.askAt).sort((a, b) => b.at.localeCompare(a.at))
    const missedShown = isFolded('asksMore') ? missed.slice(0, TASKS_SHOWN) : missed
    const taskGroups = byProject(openTasks)
    // Notes waiting for credits, by the chat they go to; the rest needs a chat, or goes to another app.
    const waitingNotes = new Map<string, { chat: SessionRow; notes: Task[] }>()
    for (const t of written.filter(isReady)) {
      const chat = chats.find(r => r.id === t.goes?.picks[0]?.id)
      if (chat) waitingNotes.set(chat.id, { chat, notes: [...(waitingNotes.get(chat.id)?.notes ?? []), t] })
    }
    const readyCount = [...waitingNotes.values()].reduce((sum, g) => sum + g.notes.length, 0)
    const otherNotes = written.filter(t => !t.goes?.sentAt && t.goes?.kind !== 'reminder').length - readyCount
    const usedUp = windows.filter(w => fullest([w]) >= OUT_AT).sort((a, b) => b.percentUsed - a.percentUsed)[0]
    const foldGroup = (name: string) => changeView($, v => ({ taskFolds: flip(v.taskFolds, name) }))
    // Its latest chat is picked and that project's chats are listed to choose another. A project
    // without chats gets a new one; only without a project is the right chat looked for.
    const moveTask = async (t: Task, project: string) => {
      const isNone = project === 'No folder'
      await $.state.set(movingTask, '')
      await $.state.set(goingTask, isNone ? '' : t.id)
      const row = latestIn(chats, project)
      const at = await $.clock.now()
      await changeTasks($, f => ({
        ...f,
        tasks: f.tasks.map(x => {
          if (x.id !== t.id) return x
          const { goes: _goes, ...rest } = x
          return { ...rest, project, ...(row ? { goes: goesTo(row, at) } : isNone ? {} : { goes: { kind: 'new' as const, picks: [], by: 'you' as const, at } }) }
        }),
      }))
      if (isNone) void findGoes(t, '')
    }
    // Under a task a chat says it finished: your word on it.
    const checkBar = (t: Task) => {
      const by = chatFor(t)
      return (
        <Box key={`check:${t.id}`} flexDirection="column" paddingLeft={3}>
          <Box key={`check:bar:${t.id}`} flexWrap="wrap" columnGap={2}>
            <Button key={`check:ok:${t.id}`} variant="secondary" onPress={() => finishTask(t)}>
              {'✓ Works'}
            </Button>
            {by && Input && (
              <Button key={`check:fix:${t.id}`} plain dimColor onPress={() => $.state.set(fixingTask, fixingId === t.id ? '' : t.id)}>
                {fixingId === t.id ? 'Cancel' : 'Not right'}
              </Button>
            )}
          </Box>
          {by && Input && fixingId === t.id && (
            <Input key={`check:wrong:${t.id}`} rows={2} submitLabel="send" autoFocus placeholder="What is wrong? Only this is sent" onSubmit={(value: string) => void sendFix(t, by, value)} />
          )}
        </Box>
      )
    }
    const taskRow = (t: Task) => {
      const days = daysLeft(t.due)
      const label = days === undefined ? '' : days < 0 ? ' late' : days === 0 ? ' due today' : ` due ${days}d`
      const addedAt = Date.parse(t.at) || 0
      const added = addedAt > 0 ? ` ${ago(addedAt, now)}` : ''
      const isOpen = openTaskId === t.id
      // A task's text is in its box when open, so its row stays one line. A question or handoff has no such
      // box: one too long for the row is shown whole under it, never broken in two.
      const canEdit = Input !== undefined && !t.askAt && !t.handoff
      const lines = cut(fullText(t), WORDS_SHOWN).split('\n').filter(line => line.trim() !== '')
      const width = cols - 7 - label.length
      const title = cut(t.title, isOpen ? width : width - added.length)
      const rest = canEdit ? [] : title === lines[0]?.trim() ? lines.slice(1) : lines
      const row = (
        <Box key={`task:${t.id}`} paddingLeft={1}>
          <Text color={days !== undefined && days <= 3 ? 'red' : 'magenta'}>{isOpen ? '● ' : '○ '}</Text>
          <Box flexGrow={1} flexShrink={1} overflow="hidden">
            <Button
              key={`task:open:${t.id}`}
              plain
              onPress={() => toggleTask(t)}
            >
              {title}
            </Button>
          </Box>
          {label !== '' && (
            <Text color={days !== undefined && days <= 3 ? 'red' : 'yellow'} bold={days !== undefined && days <= 3}>
              {label}
            </Text>
          )}
          {!isOpen && added !== '' && <Text dimColor>{added}</Text>}
          <Button key={`task:done:${t.id}`} plain onPress={async () => finishTask(isOpen && canEdit ? await keep(t) : t)}>
            {' ✓'}
          </Button>
        </Box>
      )
      const where = goesLine(t)
      const aiState = t.ai ? AI_STATES[t.ai.state] : ''
      if (!isOpen) {
        const state = t.askAt ? (t.next ? `you wrote on: ${t.next.replace(/\s+/g, ' ')}` : 'waiting for your answer') : t.why === 'asks' ? 'waiting for your answer' : t.why === 'stopped' ? 'stopped before it finished' : aiState
        if (where === '' && state === '') return row
        return (
          <Box key={`task:row:${t.id}`} flexDirection="column">
            {row}
            {where !== '' &&
              (chatFor(t) ? (
                <Box key={`task:goes:${t.id}`} paddingLeft={3}>
                  <Button key={`task:jump:${t.id}`} plain dimColor onPress={() => { const to = chatFor(t); return to ? goToChat(t, to) : undefined }}>
                    {`↗ ${where}`}
                  </Button>
                </Box>
              ) : (
                <Text key={`task:goes:${t.id}`} dimColor>{cut(`   → ${where}`, cols - 2)}</Text>
              ))}
            {state !== '' && <Text key={`task:state:${t.id}`} color="yellow">{cut(`   ${state}`, cols - 2)}</Text>}
            {t.ai?.state === 'finished' && checkBar(t)}
          </Box>
        )
      }
      const dest = chatFor(t)
      // Once the project is known, only its chats; otherwise what it might have meant, then the latest ones.
      const inProject = projectName(t)
      const others = (inProject === 'Other' ? [...(t.goes?.picks ?? []).map(pk => chats.find(r => r.id === pk.id)), ...chats.slice(0, 6)] : chats.filter(r => r.project === inProject))
        .filter((r): r is SessionRow => r !== undefined && r.id !== dest?.id)
        .filter((r, i, list) => list.findIndex(o => o.id === r.id) === i)
        .slice(0, 8)
      const isPicking = moving !== t.id && (goingId === t.id || t.goes?.kind === 'unsure')
      const chatName = findingId === t.id ? 'finding it…' : dest ? nameIn(dest, cols - 13) : t.goes?.kind === 'reminder' ? 'none, just a reminder' : t.goes?.kind === 'new' ? 'a new one' : 'pick one'
      const kept = () => (canEdit ? keep(t) : Promise.resolve(t))
      const typed = drafts.get(t.id) ?? boxText(t)
      const typedRows = typed.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / Math.max(20, cols - 8))), 0)
      const canAnswer = t.askAt !== undefined && dest !== undefined && appOf(dest.id) === 'claude'
      return (
        <Box key={`task:box:${t.id}`} flexDirection="column">
          {row}
          <Box key={`task:info:${t.id}`} flexDirection="column" paddingLeft={3} marginBottom={1}>
            {rest.map((line, i) => <Text key={`task:words:${i}`}>{line}</Text>)}
            {!canEdit &&
              t.note &&
              cut(t.note, WORDS_SHOWN)
                .split('\n')
                .filter(line => line.trim() !== '')
                .map((line, i) => <Text key={`task:note:${i}`}>{line}</Text>)}
            {t.handoff && handoffOf(t.project)?.next && <Text dimColor italic>{cut(`↳ next: ${handoffOf(t.project)?.next ?? ''}`, cols * 2)}</Text>}
            {t.why && <Text color="yellow">{t.why === 'asks' ? 'Waiting for your answer' : 'It stopped before finishing this.'}</Text>}
            {t.askAt && t.next && <Text dimColor>{cut(`You wrote instead: ${t.next.replace(/\s+/g, ' ')}`, cols * 3)}</Text>}
            {aiState !== '' && <Text key="task:ai" color="yellow">{aiState}</Text>}
            {t.ai?.state === 'finished' && checkBar(t)}
            {canEdit && Input && (
              // The one box: all of the task's text, to change or add to. Any button below saves it first.
              <Input
                key={`task:text:${t.id}`}
                value={typed}
                rows={Math.min(12, Math.max(3, typedRows + 1))}
                submitLabel="↵"
                autoFocus
                placeholder="Type the task, a note or a list"
                onInput={(value: string) => void drafts.set(t.id, value)}
                onSubmit={(value: string) => {
                  drafts.set(t.id, value)
                  void keep(t).then(() => $.ui.toast('Saved'))
                }}
              />
            )}
            {!canEdit && Input && (
              // One box: Enter answers a question; on any other task it adds a note.
              <Box key="task:write" marginTop={1}>
                <Input
                  // A new key empties the box once its text is added.
                  key={canAnswer ? `ask:input:${t.id}:${(t.note ?? '').length}` : `task:addnote:${t.id}:${(t.note ?? '').length}`}
                  rows={2}
                  submitLabel={canAnswer ? 'answer' : 'add'}
                  placeholder={canAnswer ? 'Answer it, or write a note' : '＋ Add a note or a list'}
                  onInput={(value: string) => void drafts.set(t.id, value)}
                  onSubmit={(value: string) => void (canAnswer && dest ? answerAsk(t, dest, value) : addNote(t, value))}
                />
              </Box>
            )}
            <Box key="task:goes:bar" flexWrap="wrap" columnGap={2} marginTop={1}>
              {canAnswer &&
                dest &&
                (t.labels ?? []).map(label => (
                  <Button key={`ask:pick:${label}`} variant="secondary" onPress={() => answerAsk(t, dest, label)}>
                    {label}
                  </Button>
                ))}
              {dest && !t.askAt && findingId !== t.id && (
                <Button key="task:send" variant="secondary" onPress={async () => sendTask(await kept(), dest)}>
                  {appOf(dest.id) !== 'claude' ? (againId === t.id ? '➤ Yes, copy it again' : '➤ Copy & open') : t.ai ? (againId === t.id ? '➤ Yes, send it all again' : '➤ Send again') : '➤ Send'}
                </Button>
              )}
              {dest && findingId !== t.id && (
                <Button key="task:goes:open" variant="secondary" onPress={() => goToChat(t, dest)}>
                  {'↗ Open chat'}
                </Button>
              )}
              {canAnswer && Input && (
                <Button key="ask:note" plain dimColor onPress={() => addNote(t, drafts.get(t.id) ?? '')}>
                  {'Save as note'}
                </Button>
              )}
            </Box>
            <Box key="task:where" flexDirection="column" marginTop={1}>
              <Button
                key="task:move"
                plain
                onPress={async () => {
                  await kept()
                  await $.state.set(goingTask, '')
                  await $.state.set(movingTask, moving === t.id ? '' : t.id)
                }}
              >
                {cut(`Project: ${inProject === 'Other' ? 'none' : inProject} ${moving === t.id ? '▴' : '▾'}`, cols - 5)}
              </Button>
              {moving === t.id && (
                <Box key="task:projects" flexDirection="column" paddingLeft={2} marginBottom={1}>
                  {[...new Set([...projects, ...taskGroups.keys()])]
                    .filter(name => name !== inProject && name !== 'Other')
                    .map(name => (
                      <Button key={`task:project:${name}`} plain onPress={() => moveTask(t, name)}>
                        {cut(name, cols - 7)}
                      </Button>
                    ))}
                  {inProject !== 'Other' && (
                    <Button key="task:project:Other" plain dimColor onPress={() => moveTask(t, 'No folder')}>
                      {'No project'}
                    </Button>
                  )}
                  {Input && <Input key="task:project:new" placeholder="or type a new one" onSubmit={(value: string) => void (value.trim() !== '' && moveTask(t, cut(value.trim(), 40)))} />}
                </Box>
              )}
              <Button
                key="task:goes:change"
                plain
                onPress={async () => {
                  await kept()
                  await $.state.set(movingTask, '')
                  await $.state.set(goingTask, goingId === t.id ? '' : t.id)
                }}
              >
                {`${cut(`Chat: ${chatName}`, cols - 7)} ${isPicking ? '▴' : '▾'}`}
              </Button>
              {isPicking && findingId !== t.id && (
                <Box key="task:goes:pick" flexDirection="column" paddingLeft={2}>
                  {others.map(r => (
                    <Button key={`task:goes:to:${r.id}`} plain onPress={() => pickGoes(t, r)}>
                      {inProject === 'Other' ? chatLine(r, cols - 7) : nameIn(r, cols - 7)}
                    </Button>
                  ))}
                  <Button key="task:goes:to:new" plain dimColor onPress={() => pickGoes(t, 'new')}>
                    {'A new chat'}
                  </Button>
                  <Button key="task:goes:to:reminder" plain dimColor onPress={() => pickGoes(t, 'reminder')}>
                    {'Just a reminder'}
                  </Button>
                  {Input && inProject === 'Other' && <Input key={`task:goes:hint:${t.goes?.at ?? 0}`} placeholder="or say where, e.g. the helper panel chat" onSubmit={(value: string) => void (value.trim() !== '' && findGoes(t, value))} />}
                </Box>
              )}
            </Box>
            <Box key="task:places" flexWrap="wrap" columnGap={2} marginTop={1}>
              <Text dimColor>{'New chat:'}</Text>
              {PLACES.map(place => (
                <Box key={`task:place:${place.id}`} alignItems="center" columnGap={1}>
                  {Svg && <Svg source={place.logo} alt={place.name} width={16} height={16} />}
                  <Button key={`task:to:${place.id}`} plain onPress={async () => takeTask(await kept(), place)}>
                    {place.name}
                  </Button>
                </Box>
              ))}
            </Box>
            <Box key="task:more" flexWrap="wrap" columnGap={2}>
              {t.source !== 'you' && (t.url || t.chat) && !(dest && (dest.link === t.url || dest.id === chatKeyOf(t.id))) && (
                // Antigravity can't be told which chat to open, so its name is shown to look for.
                <Button key="task:chat" plain dimColor onPress={() => $.process.run(t.url ? ['open', t.url] : t.source === 'chatgpt' ? OPEN_CHATGPT : OPEN_ANTIGRAVITY)}>
                  {cut(t.url || !t.chat ? `↗ Original chat in ${APPS[t.source]}` : `↗ ${APPS[t.source as keyof typeof APPS] ?? 'App'}: ${t.chat}`, cols - 5)}
                </Button>
              )}
              <Button key="task:copy" plain dimColor onPress={async () => copy(taskText(await kept()), 'Task')}>
                {'Copy'}
              </Button>
              {t.source === 'you' && !t.handoff && (
                <Button key="task:marksent" plain dimColor onPress={async () => (t.ai ? markUnsent(await kept()) : markSent(await kept(), dest))}>
                  {t.ai ? 'Not sent yet' : 'Already sent'}
                </Button>
              )}
            </Box>
            {t.ai && <Text key="task:sent" dimColor>{`${t.ai.state === 'finished' && t.ai.ended ? `Finished ${ago(Date.parse(t.ai.ended) || now, now)}` : `Sent ${ago(Date.parse(t.ai.at) || now, now)}`} ago`}</Text>}
          </Box>
        </Box>
      )
    }

    const taskGroup = (project: string, inGroup: Task[], isMine: boolean) => {
      const name = project
      const id = isMine ? project : `chats:${project}`
      const isShut = foldedGroups.includes(id)
      const more = `tasksMore:${id}`
      const seenTasks = !isMine && isFolded(more) ? inGroup.slice(0, TASKS_SHOWN) : inGroup
      const soonest = daysLeft(inGroup[0]?.due)
      return (
        <Box key={`taskgroup:${id}`} flexDirection="column">
          <Box key={`taskgroup:head:${id}`}>
            <Button key={`taskgroup:fold:${id}`} plain onPress={() => foldGroup(id)}>
              {`${isShut ? '▸' : '▾'} ${cut(name, cols - 12)}`}
            </Button>
            <Text dimColor>{` ${inGroup.length}`}</Text>
            {isShut && soonest !== undefined && soonest <= 3 && <Text color="red">{soonest < 0 ? ' late' : soonest === 0 ? ' today' : ` ${soonest}d`}</Text>}
          </Box>
          {!isShut && seenTasks.map(taskRow)}
          {!isShut && !isMine && inGroup.length > TASKS_SHOWN && (
            <Button key={`fold:${more}`} plain dimColor onPress={() => fold(more)}>
              {`  ${isFolded(more) ? `▸ ${inGroup.length - TASKS_SHOWN} more` : '▾ Show fewer'}`}
            </Button>
          )}
        </Box>
      )
    }

    const plaudShown = plaudItems.filter(i => !taken.includes(i.key))

    // As tall as the panel, so its lower half sits in the screen's lower half. The desktop scrolls a panel as one
    // piece (a part that stays put is for the terminal only), so the rail is placed at the row now on top.
    const railRows = Math.max(24, Math.floor(e.props.scroll?.bodyRows || e.viewport?.rows || 40) - 1)
    const railNames = railRows < 36 ? 2 : RAIL_CHATS
    // Finished and not read yet, as the app's own list marks them; one that needs you is under Needs.
    const railReady = shown.filter(r => r.mark === 'unread' && !r.isRunning && !needing.has(r.id)).sort((a, b) => b.lastActivityAt - a.lastActivityAt)
    // Opening one reads it, so it goes at once; the next look at the app's list corrects that if need be.
    const openReady = async (row: SessionRow) => {
      await openSession(row)
      await share($, 'sessions', panel.sessions.map(({ mark, ...x }) => (x.id === row.id || !mark ? x : { ...x, mark })))
    }
    const railCount = (id: string, label: string, count: number, color: string) => (
      <Box key={`rail:${id}`} flexDirection="column" alignItems="flex-end">
        <Text dimColor>{label}</Text>
        <Text bold color={count > 0 ? color : undefined} dimColor={count === 0}>{String(count)}</Text>
      </Box>
    )
    // The dots are the ones of the lists: green works, yellow needs you. At the end, so they line up at the edge.
    // Its first word; where several chats on the strip share that one, the first word that tells them apart.
    const railWords = (row: SessionRow) => row.title.replace(/\s*[–-]\s*(waiting|blocked|ongoing|done|review)\s*$/i, '').split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word))
    const onRail = [...new Map([...railReady, ...working, ...waiting].map(r => [r.id, railWords(r)])).entries()]
    const railName = (row: SessionRow) => {
      const words = railWords(row)
      const same = onRail.filter(([id, w]) => id !== row.id && w[0] === words[0]).map(([, w]) => w)
      const word = same.length === 0 ? words[0] : (words.find(x => !same.some(w => w.includes(x))) ?? words[1] ?? words[0])
      return (word ?? '').slice(0, RAIL_WORD).replace(/[-–:,.]$/, '') || 'Chat'
    }
    const railChats = (id: string, rows: SessionRow[], color: string, most = railNames) => (
      <Box key={`rail:${id}:chats`} flexDirection="column" alignItems="flex-end">
        {rows.slice(0, most).map(row => (
          <Box key={`rail:row:${id}:${row.id}`}>
            <Button key={`rail:${id}:${row.id}`} plain onPress={() => (id === 'ready' ? openReady(row) : openSession(row))}>
              {railName(row)}
            </Button>
            <Text color={color}>{inBackground(row) ? ' ○' : ' ●'}</Text>
          </Box>
        ))}
        {rows.length > most && <Text dimColor>{`+${rows.length - most}`}</Text>}
      </Box>
    )
    const rail = hasRail && (
      <Box key="rail" position="absolute" top={Math.max(0, Math.floor(e.props.scroll?.offset ?? 0))} right={0} width={RAIL - 1} height={railRows} flexDirection="column" justifyContent="space-between" alignItems="flex-end">
        <Box key="rail:top" flexDirection="column" alignItems="flex-end">
          {railCount('ready', 'Ready', railReady.length, 'blue')}
          {railChats('ready', railReady, 'blue', railNames + 2)}
        </Box>
        <Box key="rail:bottom" flexDirection="column" alignItems="flex-end">
          {railCount('tasks', 'Tasks', openTasks.length, 'magenta')}
          {toCheck.length > 0 && railCount('check', 'Check', toCheck.length, 'yellow')}
          {railCount('working', 'Work', working.length, 'green')}
          {railChats('working', working, 'green')}
          {railCount('waiting', 'Needs', waiting.length, 'yellow')}
          {railChats('waiting', waiting, 'yellow')}
          <Text key="rail:space"> </Text>
          {windows
            .filter(w => /^5|^weekly · all/i.test(w.label))
            .map(w => (
              <Box key={`rail:usage:${w.label}`} flexDirection="column" alignItems="flex-end">
                <Text bold color={w.percentUsed >= 80 ? 'red' : w.percentUsed >= 60 ? 'yellow' : 'green'}>{`${w.label.startsWith('5') ? '5h' : 'Wk'} ${w.percentUsed}%`}</Text>
                <Text dimColor>{w.resetsIn}</Text>
              </Box>
            ))}
        </Box>
      </Box>
    )

    return (
      <Box flexDirection="column" position="relative" minHeight={hasRail ? railRows : undefined} paddingRight={hasRail ? RAIL : 0}>
        {problem !== '' && <Text color="red">{cut(problem, cols)}</Text>}
        {windows.length > 0 && (
          <Box key="usage" flexWrap="wrap" columnGap={2}>
            {windows.map(w => (
              <Text key={`usage:${w.label}`}>
                <Text dimColor>{w.label.startsWith('5') ? '5h ' : w.label.startsWith('Weekly · all') ? 'Week ' : `${cut(w.label, 14)} `}</Text>
                <Text color={w.percentUsed >= 80 ? 'red' : w.percentUsed >= 60 ? 'yellow' : 'green'} bold={w.percentUsed >= 80}>
                  {`${w.percentUsed}%`}
                </Text>
                <Text dimColor>{` · ${w.resetsIn}`}</Text>
              </Text>
            ))}
          </Box>
        )}
        {windows.length === 0 && <Text dimColor>{cut(`Usage: ${whyNoUsage || 'loading…'}`, cols)}</Text>}
        {fullest(windows) >= SWITCH_AT && (
          <Box key="switch" flexDirection="column">
            <Text color="yellow">{cut(`Claude is ${fullest(windows)}% used. Carry this chat on in:`, cols)}</Text>
            <Box key="switch:places" flexWrap="wrap" columnGap={3}>
              {PLACES.filter(place => place.id !== 'claude').map(place => (
                <Box key={`switch:place:${place.id}`} alignItems="center" columnGap={1}>
                  {Svg && <Svg source={place.logo} alt={place.name} width={16} height={16} />}
                  <Button key={`switch:to:${place.id}`} plain onPress={() => switchTo(place)}>
                    {place.name}
                  </Button>
                  {place.id === 'codex' && codexFull >= 0 && <Text dimColor>{`${codexFull}% used`}</Text>}
                </Box>
              ))}
            </Box>
          </Box>
        )}
        {stale.length > 0 && (
          <Box key="tidy" flexDirection="column">
            {!armed && (
              <Button key="tidy:go" plain dimColor onPress={() => tidy()}>
                {`🧹 Archive ${stale.length} finished chat${stale.length === 1 ? '' : 's'}…`}
              </Button>
            )}
            {armed && <Text>{'Archive these Claude chats?'}</Text>}
            {armed && stale.map(r => <Text key={`tidy:chat:${r.id}`} dimColor>{cut(`  • ${r.title}`, cols)}</Text>)}
            {armed && <Text dimColor>{'Marked done, quiet for 3 days. They leave the sidebar but are not deleted.'}</Text>}
            {armed && (
              <Box key="tidy:choose" columnGap={2}>
                <Button key="tidy:go" variant="secondary" onPress={() => tidy()}>
                  {'Archive'}
                </Button>
                <Button key="tidy:cancel" plain dimColor onPress={() => $.state.set(tidyArmed, false)}>
                  {'Cancel'}
                </Button>
              </Box>
            )}
          </Box>
        )}
        {p.view.credits === 'out' && usedUp && readyCount > 0 && (
          <Text key="credits:out" dimColor>{cut(`${readyCount} note${readyCount === 1 ? '' : 's'} ready to send when it resets in ${usedUp.resetsIn}`, cols)}</Text>
        )}
        {p.view.credits === 'back' && readyCount > 0 && (
          <Box key="credits" flexDirection="column" marginTop={1}>
            {header('credits', 'Credits are back', 'green', readyCount)}
            {!isFolded('credits') &&
              [...waitingNotes.values()].map(({ chat, notes }) => (
                <Box key={`credits:chat:${chat.id}`} flexDirection="column" paddingLeft={1} marginBottom={1}>
                  <Button key={`credits:open:${chat.id}`} plain onPress={() => openSession(chat)}>
                    {`→ ${chatLine(chat, cols - 5)}`}
                  </Button>
                  {notes.map(t => (
                    // Opens it under Tasks, to read it whole, edit it or change its chat.
                    <Button key={`credits:note:${t.id}`} plain dimColor onPress={() => $.state.set(openTask, t.id)}>
                      {cut(`   • ${t.title}`, cols - 3)}
                    </Button>
                  ))}
                  <Box key={`credits:bar:${chat.id}`} paddingLeft={2}>
                    <Button key={`credits:send:${chat.id}`} variant="secondary" onPress={() => sendNotes([{ chat, notes }])}>
                      {notes.length === 1 ? '➤ Send' : `➤ Send all ${notes.length}`}
                    </Button>
                  </Box>
                </Box>
              ))}
            {!isFolded('credits') && otherNotes > 0 && <Text dimColor>{cut(`  ${otherNotes} more under Tasks: new chat, other app or no chat yet`, cols)}</Text>}
            {!isFolded('credits') && (
              <Button key="credits:later" plain dimColor onPress={() => changeView($, () => ({ credits: '' }))}>
                {'  Hide until next time'}
              </Button>
            )}
          </Box>
        )}
        {gap('gap:usage')}
        {header('tasks', 'Tasks', 'magenta', openTasks.length)}
        {!isFolded('tasks') && openTasks.length === 0 && <Text dimColor>{cut(`  ${whyNoTasks || 'No open tasks.'}`, cols)}</Text>}
        {!isFolded('tasks') && toCheck.length > 0 && (
          <Box key="tasks:check" flexDirection="column" marginBottom={1}>
            <Text bold>{`To check · ${toCheck.length}`}</Text>
            {toCheck.map(taskRow)}
          </Box>
        )}
        {!isFolded('tasks') && withAi.length > 0 && (
          <Box key="tasks:ai" flexDirection="column" marginBottom={1}>
            <Text bold>{`With AI · ${withAi.length}`}</Text>
            {withAi.map(taskRow)}
          </Box>
        )}
        {!isFolded('tasks') && written.length > 0 && <Text key="tasks:mine" bold>{`You wrote · ${written.length}`}</Text>}
        {!isFolded('tasks') && [...byProject(written).entries()].map(([name, inGroup]) => taskGroup(name, inGroup, true))}
        {!isFolded('tasks') && missed.length > 0 && (
          <Box key="tasks:asks" flexDirection="column" marginTop={written.length > 0 ? 1 : 0}>
            <Text bold>{`Questions you missed · ${missed.length}`}</Text>
            {missedShown.map(taskRow)}
            {missed.length > TASKS_SHOWN && (
              <Button key="fold:asksMore" plain dimColor onPress={() => fold('asksMore')}>
                {`  ${isFolded('asksMore') ? `▸ ${missed.length - TASKS_SHOWN} more` : '▾ Show fewer'}`}
              </Button>
            )}
          </Box>
        )}
        {!isFolded('tasks') && fromChats.length > 0 && (
          <Box key="tasks:chats" marginTop={written.length + missed.length > 0 ? 1 : 0}>
            <Text bold>{`Unfinished in your chats · ${fromChats.length}`}</Text>
          </Box>
        )}
        {!isFolded('tasks') && [...byProject(fromChats).entries()].map(([name, inGroup]) => taskGroup(name, inGroup, false))}
        {!isFolded('tasks') &&
          Input &&
          (addBox === '' ? (
            // A real button with space around it, so it stands out from the rows of text.
            <Box key="task:foot" flexWrap="wrap" columnGap={2} marginTop={1} paddingLeft={1}>
              <Button key="task:addOpen" variant="secondary" onPress={() => $.state.set(addingTask, 'open')}>
                {'＋ Add a task'}
              </Button>
              {readyCount > 0 && !(p.view.credits === 'out' && usedUp) && (
                <Button key="task:sendAll" variant="secondary" onPress={() => sendNotes([...waitingNotes.values()])}>
                  {`➤ Send ${readyCount === 1 ? '1 task' : `all ${readyCount}`}${waitingNotes.size > 1 ? ` to ${waitingNotes.size} chats` : ''}`}
                </Button>
              )}
              {readyCount > 0 && otherNotes > 0 && <Text key="task:sendRest" dimColor>{cut(`${otherNotes} not included: new chat, other app or no chat yet`, cols - 2)}</Text>}
            </Box>
          ) : (
            <Box key="task:addbox" flexDirection="column" marginTop={1}>
              <Box key="task:addbar">
                <Button key="task:addproj" plain dimColor={addProject === ''} onPress={() => $.state.set(addingTask, addBox === 'project' ? 'open' : 'project')}>
                  {`⌂ ${addProject === '' ? 'No project' : cut(addProject, cols - 20)} ${addBox === 'project' ? '▴' : '▾'}`}
                </Button>
                <Box flexGrow={1} />
                <Button key="task:paste" plain onPress={() => pasteTask()}>
                  {'📋 Paste'}
                </Button>
                <Button key="task:addClose" plain dimColor onPress={() => $.state.set(addingTask, '')}>
                  {'  ✕'}
                </Button>
              </Box>
              {addBox === 'project' && (
                <Box key="task:addpick" paddingLeft={2} flexDirection="column">
                  <Button key="task:addpick:none" plain dimColor onPress={() => chooseAddProject('')}>
                    {addProject === '' ? '● No project' : 'No project'}
                  </Button>
                  {projects.slice(0, 10).map(name => (
                    <Button key={`task:addpick:${name}`} plain onPress={() => chooseAddProject(name)}>
                      {cut(`${name === addProject ? '● ' : ''}${name}${latestIn(chats, name) ? ` → ${latestIn(chats, name)?.title}` : ''}`, cols - 4)}
                    </Button>
                  ))}
                </Box>
              )}
              <Text key="task:addgoes" dimColor>
                {cut(latestIn(chats, addProject) ? `Goes to: ${latestIn(chats, addProject)?.title}` : 'The right chat is found when you add it', cols)}
              </Text>
              <Input
                key="task:add"
                rows={2}
                submitLabel="add"
                autoFocus
                placeholder="Type the task (12 Dec sets a deadline). Lines under it become its list"
                onSubmit={(value: string) => void saveNewTask(value)}
              />
            </Box>
          ))}
        {!isFolded('tasks') && !Input && <Text dimColor>{cut('＋ /note @project your task 30 Nov', cols)}</Text>}
        {gap('gap:tasks')}
        {upcoming.length > 0 && header('coming', 'Coming up', 'red', upcoming.length)}
        {upcoming.length > 0 &&
          !isFolded('coming') &&
          upcoming.map(d => {
            const days = daysLeft(d.due) ?? 0
            return (
              <Box key={`due:${d.course}:${d.title}`}>
                <Box flexGrow={1} flexShrink={1} overflow="hidden">
                  <Button key={`due:open:${d.course}:${d.title}`} plain onPress={() => $.process.run(['open', d.file])}>
                    {cut(`${d.title.replace(/\s*\(.*\)$/, '')} · ${d.course}`, cols - 8)}
                  </Button>
                </Box>
                <Text color={days <= 3 ? 'red' : 'yellow'} bold={days <= 3}>
                  {` ${days === 0 ? 'today' : `${days}d`}`}
                </Text>
              </Box>
            )
          })}
        {upcoming.length > 0 && gap('gap:coming')}

        {header('waiting', 'Needs you', 'yellow', waiting.length)}
        {!isFolded('waiting') &&
          (waiting.length > 0 ? (
            waiting.map(row => (
              <Box key={`waitbox:${row.id}`} flexDirection="column">
                {chatRow(row, 'yellow', 'wait', true)}
                {promptChips(row)}
                {asksOf(row).map((text, i, list) => (
                  <Text key={`ask:${row.id}:${i}`} dimColor italic>{cut(`  ${list.length > 1 ? `${i + 1}. ` : ''}${text}`, cols * 2)}</Text>
                ))}
                {Input && (
                  <Input
                    key={`reply:${row.id}:${sinceOf(row)}`}
                    placeholder="Reply here…"
                    onSubmit={(value: string) => void reply(row, value)}
                  />
                )}
              </Box>
            ))
          ) : (
            <Text dimColor>  Nothing is waiting on you.</Text>
          ))}
        {working.length > 0 && gap('gap:working')}
        {working.length > 0 && header('working', 'Working', 'green', working.length)}
        {working.length > 0 &&
          !isFolded('working') &&
          working.map(row => (
            <Box key={`runbox:${row.id}`} flexDirection="column">
              {chatRow(row, 'green', 'run', false)}
              {inBackground(row) && <Text dimColor>{'  still running in the background'}</Text>}
              {promptChips(row)}
            </Box>
          ))}
        {isAddingPrompt && Input && (
          <Input
            key={`qp:add:${promptList.length}`}
            autoFocus
            placeholder="New quick prompt, Enter to save"
            onSubmit={(value: string) => void (value.trim() === '' ? undefined : changePrompts($, l => [...l, value.trim()]))}
          />
        )}

        {/* Hidden while Plaud refuses reads; it comes back on its own once Plaud answers. */}
        {whyNoPlaud === '' && (
          <Box key="plaud" flexDirection="column">
            {gap('gap:plaud')}
            {header('plaud', 'From Plaud', 'white', plaudShown.length)}
            {!isFolded('plaud') &&
              (plaudShown.length > 0 ? (
                plaudShown.slice(0, 8).map(item => (
                  <Box key={`plaud:${item.key}`}>
                    <Box flexGrow={1} flexShrink={1} overflow="hidden">
                      <Text>{cut(item.text, cols - 10)}</Text>
                    </Box>
                    <Button key={`plaud:add:${item.key}`} plain onPress={() => takePlaud(item, true)}>
                      {' ＋task'}
                    </Button>
                    <Button key={`plaud:skip:${item.key}`} plain dimColor onPress={() => takePlaud(item, false)}>
                      {' ✕'}
                    </Button>
                  </Box>
                ))
              ) : (
                <Text dimColor>{`  No new action items from the last ${PLAUD_DAYS} days.`}</Text>
              ))}
          </Box>
        )}

        {gap('gap:links')}
        {header('links', 'Links', 'blue', linkRows.length)}
        {!isFolded('links') &&
          (linkRows.length > 0 ? (
            linkRows.slice(0, LINKS_SHOWN).map(linkLine)
          ) : (
            <Text dimColor>  Gathering your links from the past month…</Text>
          ))}
        {!isFolded('links') && linkRows.length > LINKS_SHOWN && (
          <Box key="links:moreHead">
            <Button key="fold:linksMore" plain dimColor onPress={() => fold('linksMore')}>
              {`  ${isFolded('linksMore') ? '▸' : '▾'} ${linkRows.length - LINKS_SHOWN} more`}
            </Button>
          </Box>
        )}
        {!isFolded('links') && linkRows.length > LINKS_SHOWN && !isFolded('linksMore') && linkRows.slice(LINKS_SHOWN).map(linkLine)}
        {!isFolded('links') &&
          (isAddingLink && Input ? (
            <Input
              key="links:add"
              autoFocus
              placeholder="Paste a link, then a name (optional)"
              onSubmit={(value: string) => void (value.trim() === '' ? $.state.set(addingLink, false) : addMyLink($, value))}
            />
          ) : (
            <Box key="links:foot" marginTop={1} paddingLeft={1}>
              <Button key="links:addOpen" variant="secondary" onPress={() => $.state.set(addingLink, true)}>
                {'＋ Add a link'}
              </Button>
            </Box>
          ))}

        {gap('gap:recent')}
        {header('recent', 'Recent files', 'white', files.length)}
        {!isFolded('recent') &&
          files.slice(0, isFolded('filesMore') ? FILES_SHOWN : undefined).map(f => (
            <Box key={`file:${f.path}`}>
              <Box flexGrow={1} flexShrink={1} overflow="hidden">
                <Button key={`file:open:${f.path}`} plain onPress={() => $.process.run(['open', f.path])}>
                  {cut(f.name, cols - 8 - (f.from ? f.from.length + 1 : 0))}
                </Button>
              </Box>
              <Text dimColor>{`${f.from ? ` ${f.from}` : ''} ${ago(Date.parse(f.used), now)}`}</Text>
              <Button key={`file:done:${f.path}`} plain dimColor onPress={() => finishItem({ kind: 'file', key: f.path, title: f.name, url: f.path })}>
                {' ✓'}
              </Button>
            </Box>
          ))}
        {!isFolded('recent') && files.length > FILES_SHOWN && (
          <Box key="files:moreHead">
            <Button key="fold:filesMore" plain dimColor onPress={() => fold('filesMore')}>
              {isFolded('filesMore') ? `  ▸ ${files.length - FILES_SHOWN} more` : '  ▴ Show fewer'}
            </Button>
          </Box>
        )}

        {/* Everything ticked off, whichever list it came from. */}
        {doneRows.length > 0 && gap('gap:done')}
        {doneRows.length > 0 && header('allDone', 'Done', 'green', doneRows.length)}
        {doneRows.length > 1 && !isFolded('allDone') && !clearing && (
          <Box key="done:clearHead">
            <Button key="done:clear" variant="secondary" onPress={() => $.state.set(clearArmed, true)}>
              {`✕ Remove all ${doneRows.length}`}
            </Button>
          </Box>
        )}
        {doneRows.length > 1 && !isFolded('allDone') && clearing && (
          <Box key="done:clearAsk" flexDirection="column">
            <Text>{cut(`Remove all ${doneRows.length}? You can't undo this.`, cols)}</Text>
            <Box key="done:clearChoose" columnGap={2}>
              <Button key="done:clearYes" variant="secondary" onPress={() => clearDone()}>
                {'Remove all'}
              </Button>
              <Button key="done:clearNo" plain dimColor onPress={() => $.state.set(clearArmed, false)}>
                {'Cancel'}
              </Button>
            </Box>
          </Box>
        )}
        {doneRows.length > 0 && !isFolded('allDone') && doneRows.slice(0, isFolded('doneMore') ? DONE_SHOWN : undefined).map(doneLine)}
        {!isFolded('allDone') && doneRows.length > DONE_SHOWN && (
          <Box key="done:moreHead">
            <Button key="fold:doneMore" plain dimColor onPress={() => fold('doneMore')}>
              {isFolded('doneMore') ? `  ▸ ${doneRows.length - DONE_SHOWN} more` : '  ▴ Show fewer'}
            </Button>
          </Box>
        )}

        {gap('gap:version')}
        <Text dimColor>{`Helper ${VERSION}`}</Text>
        {rail}
      </Box>
    )
  })
}
