import type { EngineInterface, Register } from 'claude-code'

import type { ArchiveEntry, Ask, CodexChat, DoneItem, Due, Handoff, LinkRow, Note, PlaudItem, RecentFile, SessionRow, Task, TaskFile, UsageWindow, View, Panel } from '../types'

const PANE = 'helper'
// Kept outside the plugin folder, so updating the plugin keeps your tasks and links.
const dataDir = ($: EngineInterface) => `${$.plugin.root.split('/.claude/')[0]}/.claude/helper-data`
const TITLE = 'Helper'
// Drawn at the bottom of the panel, so a stale copy is easy to spot.
const VERSION = 'v0.26.0'
// Opening width when you have never resized the panel.
const DEFAULT_COLUMNS = 48
const POLL_MS = 15_000
const DAY = 86_400_000
// A chat that waits on you shows for this long after its last activity.
const WAIT_MS = 3 * DAY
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
// The task you added yourself that is being edited, by id.
const editingTask = { plugin: 'helper', key: 'editingTask' } as const
// The task whose text is showing, by id.
const openTask = { plugin: 'helper', key: 'openTask' } as const
const tasksFile = ($: EngineInterface) => `${dataDir($)}/tasks.json`
// Chats active this many days back are read for tasks, this often.
const TASK_DAYS = 21
const TASKS_MS = 20 * 60_000
// A project's Antigravity chats are first read this far back; older work there is mostly finished.
const FIRST_LOOK_MS = 3 * DAY
const APPS = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' } as const
// By bundle id: Antigravity IDE is another app.
const OPEN_ANTIGRAVITY = ['open', '-b', 'com.google.antigravity']
// Tasks shown under a project before "more".
const TASKS_SHOWN = 8
// The id of the task being moved to another project.
const movingTask = { plugin: 'helper', key: 'movingTask' } as const
// How much of a task's text the panel shows; all of it is sent or copied.
const WORDS_SHOWN = 1200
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
// This chat is reading tasks now; other chats are kept out by the script's lock file.
let readingTasks = false
const TASK_SYSTEM = [
  'You keep one person\'s to-do list. You get the new messages they typed to their AI assistants (Claude, Codex and Antigravity) in one project\'s chats since the list was last updated, and the tasks already listed or handled before. Add only work that is new.',
  'Rules:',
  '- A new task is a new piece of work the person started asking for, or something they said they must do themselves (submit, email, meet, study for an exam).',
  '- Follow-ups on work already listed or handled (fix slide 5, try again, continue, commit, move the logo) are not new tasks. Neither are quick questions or chit-chat.',
  '- Never list anything from the "already listed or handled" list again, reworded, split up or narrowed down.',
  '- title: a short imperative, at most 8 words, in the person\'s own terms.',
  '- due: YYYY-MM-DD only when the person gave or clearly implied a date ("by Friday", "exam on the 12th"), worked out from the date of that message. Otherwise null.',
  '- chat: the id (c1, c2, ...) of the chat the task comes from.',
  '- msg: the number of the message in that chat that describes the task best.',
  '- At most 3 tasks. Most of the time there is nothing new: answer [].',
  'Answer with a JSON array only, like [{"title": "Draft the grant proposal", "due": null, "chat": "c1", "msg": 2}], or [].',
].join('\n')
const addingPrompt = { plugin: 'helper', key: 'addingPrompt' } as const
// Tidy asks twice: the first press arms it.
const tidyArmed = { plugin: 'helper', key: 'tidyArmed' } as const
// A done chat quiet this long can be tidied away.
const TIDY_MS = 3 * DAY
const EXTRAS_MS = 10 * 60_000
const PLAUD_MS = 30 * 60_000
// Plaud recordings from this many days back are read for action items.
const PLAUD_DAYS = 7
const promptsFile = ($: EngineInterface) => `${dataDir($)}/prompts.json`
const notesFile = ($: EngineInterface) => `${dataDir($)}/notes.json`

type Raw = {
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

// Every chat runs its own copy of this mod. What the panels show is kept in data/shared/, so they all
// show the same: one chat reads a thing when it is due, the others take it over within WATCH_MS.
const WATCH_MS = 2_000
// Read by one chat for all; each is a file there. What went wrong in one chat is never shared.
const SHARED = ['sessions', 'asks', 'usage', 'coming', 'codex', 'codexUsed', 'handoffs', 'plaud', 'plaudNote', 'recent', 'links', 'tasksNote'] as const
const NO_VIEW: View = { folded: [], taskFolds: [], archive: [], hiddenLinks: [], plaudTaken: [], doneItems: [] }
const EMPTY: Panel = {
  sessions: [],
  error: '',
  asks: {},
  usage: [],
  usageNote: '',
  coming: [],
  codex: [],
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
type ChatSaid = { key: string; source: keyof typeof APPS; title: string; project: string; cwd?: string; url: string; at: string; sig: string; said: { at: string; text: string }[] }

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
  await changeTasks($, f => ({
    ...f,
    tasks: [{ id: newId(f, now), title: text, project, source: 'you', at: new Date(now).toISOString(), ...(split.note ? { note: split.note } : {}), ...(due ? { due } : {}) }, ...f.tasks],
  }))
  return `Task added: ${cut(text, 60)}${project ? ` · ${project}` : ''}${due ? ` · due ${due}` : ''}`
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
  // One you wrote a note on stays.
  return file.tasks.filter(t => t.words && !t.note && (t.saidAt ?? '') < (last.get(t.words) ?? ''))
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
function handledIn(file: TaskFile, group: string, project: string): string[] {
  return [...[...file.tasks, ...file.done].filter(t => t.group === group || (project !== 'No folder' && t.project === project)).map(t => t.title), ...(file.removed[group] ?? [])]
}

// Asks Haiku for new tasks in one project's new messages. Undefined when it couldn't answer.
async function extractTasks($: EngineInterface, group: string, list: ChatSaid[], fresh: ChatSaid[], file: TaskFile, now: number): Promise<Task[] | undefined> {
  const refs = new Map(fresh.map((c, i) => [`c${i + 1}`, c]))
  const budget = Math.max(1500, Math.floor(12_000 / fresh.length))
  const chatText = [...refs.entries()].map(([ref, c]) => {
    const picked: string[] = []
    let room = budget
    for (const [i, s] of [...c.said.entries()].reverse()) {
      const line = `${i + 1}. [${isoDay(Date.parse(s.at))}] ${s.text}`
      if (line.length > room) break
      picked.unshift(line)
      room -= line.length
    }
    // What the chat is for, when its first message isn't among the new ones.
    const first = list.find(x => x.key === c.key)?.said[0]
    const about = first && !c.said.some(s => s.at === first.at) ? [`What the chat is about (its first message): ${cut(first.text, 300)}`] : []
    return [`Chat ${ref}: "${c.title}" (${APPS[c.source]})`, ...about, 'New messages, oldest first:', ...picked].join('\n')
  })
  const project = list[0]?.project ?? ''
  const handled = handledIn(file, group, project)
  const prompt = [
    `Today is ${new Date(now).toLocaleDateString('en-US', { weekday: 'long' })}, ${isoDay(now)}.`,
    project !== 'No folder' ? `Project: ${project}` : 'A chat with no project folder.',
    '',
    chatText.join('\n\n'),
    handled.length > 0 ? `\nAlready listed or handled (never list these again):\n${handled.map(t => `- ${t}`).join('\n')}` : '',
    '\nNew tasks as JSON:',
  ].join('\n')
  const reply = await $.model.complete({ model: 'haiku', system: TASK_SYSTEM, prompt, maxTokens: 400, timeoutMs: 90_000 })
  if (!reply.isAnswered) return undefined
  const json = /\[[\s\S]*\]/.exec(reply.text)?.[0]
  if (!json) return undefined
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    return undefined
  }
  if (!Array.isArray(raw)) return undefined
  const out: Task[] = []
  for (const item of raw.slice(0, 5) as { title?: unknown; due?: unknown; chat?: unknown; msg?: unknown }[]) {
    const title = typeof item?.title === 'string' ? item.title.trim().replace(/\.$/, '') : ''
    if (title === '' || [...handled, ...out.map(t => t.title)].some(x => sameTask(x, title))) continue
    const chat = refs.get(String(item.chat)) ?? fresh[0]
    if (!chat) continue
    const due = typeof item.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.due) ? item.due : undefined
    // Which message it came from, so its words can be shown; fillWords looks for it when this is missing.
    const saidAt = chat.said[Number(item.msg) - 1]?.at
    out.push({ id: `${chat.key}:${squash(title).slice(0, 40)}`, title: cut(title, 90), project: chat.project, source: chat.source, ...(chat.url ? { url: chat.url } : { chat: chat.title }), ...(chat.cwd ? { cwd: chat.cwd } : {}), group, at: chat.at, ...(saidAt ? { saidAt } : {}), ...(due ? { due } : {}) })
  }
  return out
}

// Reads your chats for new tasks. Only messages typed since the last read are looked at, a task
// already listed or removed is never added again, and only one chat at a time does the reading.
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
    // A project's chats are read together, so one piece of work is one task; chats with no folder stand alone.
    const groups = new Map<string, ChatSaid[]>()
    for (const c of chats) {
      const g = c.project === 'No folder' ? c.key : c.project
      groups.set(g, [...(groups.get(g) ?? []), c])
    }
    const sigOf = (list: ChatSaid[]) => list.map(c => c.sig).sort().join(',')
    const newestIn = (list: ChatSaid[]) => Math.max(0, ...list.flatMap(c => c.said.map(x => Date.parse(x.at) || 0)))
    // Projects read before messages were tracked: everything they said then counts as read.
    const unmarked = [...groups.entries()].filter(([g]) => start.groups[g] !== undefined && start.readTo[g] === undefined)
    if (unmarked.length > 0) {
      await changeTasks($, f => ({
        ...f,
        readTo: { ...f.readTo, ...Object.fromEntries(unmarked.map(([g, list]) => [g, new Date(newestIn(list)).toISOString()])) },
      }))
    }
    const marks = (await readTaskFile($)).readTo
    const changed = [...groups.entries()].filter(([g, list]) => start.groups[g] !== sigOf(list))
    if (changed.length > 0 && start.tasks.length === 0) await setIfNew($, 'tasksNote', 'Reading your chats for tasks…')
    for (const [group, list] of changed) {
      // Only what you typed after the last read; a project never read before is read whole.
      // Antigravity chats keep their own mark: they were added after the rest had been read.
      const mark = `antigravity|${group}`
      const since = Date.parse(marks[group] ?? '') || 0
      const sinceThere = Date.parse(marks[mark] ?? '') || now - FIRST_LOOK_MS
      const there = list.filter(c => c.source === 'antigravity')
      const here = list.filter(c => c.source !== 'antigravity')
      const fresh = list
        .map(c => ({ ...c, said: c.said.filter(x => (Date.parse(x.at) || 0) > (c.source === 'antigravity' ? sinceThere : since)) }))
        .filter(c => c.said.length > 0)
      let found: Task[] | undefined = []
      if (fresh.length > 0) {
        try {
          found = await extractTasks($, group, list, fresh, await readTaskFile($), now)
        } catch {
          found = undefined
        }
      }
      // Not answered: asked again next time.
      if (found === undefined) continue
      const read = found
      await changeTasks($, f => {
        // Checked again here: another chat may have added or removed tasks meanwhile.
        const handled = handledIn(f, group, list[0]?.project ?? '')
        const added = read.filter(t => !handled.some(x => sameTask(x, t.title)))
        return {
          ...f,
          tasks: [...added, ...f.tasks],
          groups: { ...f.groups, [group]: sigOf(list) },
          readTo: {
            ...f.readTo,
            [group]: new Date(Math.max(since, newestIn(here.length > 0 ? here : list))).toISOString(),
            ...(there.length > 0 ? { [mark]: new Date(Math.max(sinceThere, newestIn(there))).toISOString() } : {}),
          },
        }
      })
    }
    await fillWords($).catch(() => undefined)
    await dropRepeats($)
    // Tasks stay until you ✓ or ✕ them. What was read long ago is forgotten: those messages are past the 21 days anyway.
    const cutoff = now - TASK_DAYS * DAY
    if (Object.values(start.readTo).some(at => (Date.parse(at) || 0) < cutoff)) {
      await changeTasks($, f => {
        const old = new Set(Object.entries(f.readTo).filter(([, at]) => (Date.parse(at) || 0) < cutoff).map(([g]) => g))
        return {
          ...f,
          groups: Object.fromEntries(Object.entries(f.groups).filter(([g]) => !old.has(g))),
          readTo: Object.fromEntries(Object.entries(f.readTo).filter(([g]) => !old.has(g))),
        }
      })
    }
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
    if (fullest(parsed.plan.windows ?? []) >= SWITCH_AT) await readCodexUsed($).catch(() => undefined)
    return true
  } catch (err) {
    await setIfNew($, 'usageNote', cut(err instanceof Error ? err.message : String(err), 80))
    return false
  }
}

// The question at the end of a chat's last reply: its last line with a "?", else its last line.
function lastAsk(transcript: string): string {
  const at = transcript.lastIndexOf('[assistant] ')
  if (at < 0) return ''
  const reply = transcript.slice(at + 12).split(/\n\[(?:result|user|tool)/)[0] ?? ''
  const lines = reply
    .split('\n')
    .map(l => l.replace(/[*_`#>]/g, '').replace(/^\s*[-•]\s*/, '').trim())
    .filter(l => l !== '' && !/^https?:\/\//.test(l))
  const question = [...lines].reverse().find(l => l.includes('?'))
  return question ?? lines[lines.length - 1] ?? ''
}

// What this chat last answered: the app won't let a chat read its own log.
let myAnswer = ''

const isWaiting = (r: SessionRow, now: number) => !r.isRunning && WAITING.test(r.title) && now - r.lastActivityAt < WAIT_MS

// Reads what each waiting chat last said, once per new activity. Every chat looks, as none can read itself.
async function readAsks($: EngineInterface) {
  const now = await $.clock.now()
  const rows = panel.sessions
  const cache = panel.asks
  const { value: myId = '' } = await $.state.get(here)
  const next: Record<string, Ask> = {}
  for (const row of rows.filter(r => isWaiting(r, now))) {
    const known = cache[row.id]
    if (known && known.at === row.lastActivityAt) {
      next[row.id] = known
      continue
    }
    if (row.id === myId) {
      if (myAnswer !== '') next[row.id] = { at: row.lastActivityAt, text: lastAsk(`[assistant] ${myAnswer}`) }
      continue
    }
    try {
      const result = await $.mcp.call('ccd_session_mgmt', 'list_events', { session_id: row.id, limit: 4 })
      next[row.id] = { at: row.lastActivityAt, text: result.isError ? '' : lastAsk(textOf(result)) }
    } catch {
      next[row.id] = { at: row.lastActivityAt, text: '' }
    }
  }
  await share($, 'asks', next)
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
      if (out.exitCode === 0) rows.push(...(JSON.parse(out.stdout) as LinkRow[]))
      else keep(l => !isArtifact(l))
    } catch {
      keep(l => !isArtifact(l))
    }
  } else keep(l => !isArtifact(l))
  rows.push(...(await readMyLinks($)))
  rows.push(...(await readCaught($)).filter(l => (Date.parse(l.at) || 0) >= since))
  const byUrl = new Map<string, LinkRow>()
  for (const row of rows) {
    const known = byUrl.get(row.url)
    if (!known || (Date.parse(row.at) || 0) > (Date.parse(known.at) || 0)) byUrl.set(row.url, { ...known, ...row, mine: row.mine || known?.mine })
  }
  const merged = [...byUrl.values()].sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
  if (merged.length > 0) await share($, 'links', merged)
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

type Owners = { github?: string; huggingface?: string; chatgpt?: string }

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
    for (const m of text.matchAll(/https:\/\/([a-z0-9-]+)\.(vercel\.app|pages\.dev|netlify\.app|web\.app|fly\.dev|onrender\.com|surge\.sh)/gi)) {
      put('site', `https://${(m[1] ?? '').toLowerCase()}.${m[2]}/`, prettySlug(m[1] ?? 'site'))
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
  const { project } = await sessionProject($)
  const seen = linksIn(text, owners, opts)
  if (seen.length === 0) return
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
  if (merged.length > 0) await share($, 'links', merged)
}

// What a new chat in a project should know: tasks due soon, open tasks, the
// handoff's next step, other chats there waiting on you, and course deadlines.
async function projectBrief($: EngineInterface): Promise<string> {
  const { project, cwd } = await sessionProject($)
  const now = await $.clock.now()
  const daysTo = (due?: string) => calendarDays(due, now)
  const when = (days: number) => (days < 0 ? `overdue by ${-days} day${days === -1 ? '' : 's'}` : days === 0 ? 'due today' : days === 1 ? 'due tomorrow' : `due in ${days} days`)
  const allTasks = (await readTaskFile($)).tasks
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
    .filter(r => r.project === project && project !== 'No folder' && r.id !== id && r.id !== `local_${id}` && !r.isRunning && WAITING.test(r.title) && now - r.lastActivityAt < WAIT_MS)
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
    const out = await $.process.run(['python3', '-I', `${$.plugin.root}/scripts/recent_files.py`, String(FILES_READ)], { timeoutMs: 60_000 })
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
      void catchLinks($, `${input}\n${output}`, { deploy: DEPLOYS.test(input) }).catch(() => undefined)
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
      myAnswer = e.answer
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
    const files = p.recent.filter(f => !offList.has(f.path)).slice(0, FILES_SHOWN)
    const allLinks = p.links
    const { value: isAddingLink = false } = await $.state.get(addingLink)
    // Ports get reused, so hiding a local page hides that page, not whatever runs there next.
    const hideKey = (l: LinkRow) => (l.kind === 'localhost' ? `${l.url} ${l.title}` : l.url)
    const linkRows = allLinks.filter(l => !offList.has(hideKey(l)))
    const taskList = p.tasks
    const whyNoTasks = p.tasksNote
    const { value: editTaskId = '' } = await $.state.get(editingTask)
    const { value: openTaskId = '' } = await $.state.get(openTask)
    const finished = p.doneTasks
    const codexFull = p.codexUsed
    const { value: moving = '' } = await $.state.get(movingTask)
    const promptList = p.prompts
    const { value: isAddingPrompt = false } = await $.state.get(addingPrompt)
    const { value: armed = false } = await $.state.get(tidyArmed)
    const codexChats = p.codex
    const handoffMap = p.handoffs
    const now = await $.clock.now()
    const cols = Math.max(24, e.props.bodyColumns ?? 40)
    // Remember the docked width when you drag it, so the next open matches it. Only then: a panel
    // still open at an older width must not bring that one back.
    if (e.props.placement === 'dock' && e.props.bodyColumns) {
      if (drawnColumns !== 0 && drawnColumns !== e.props.bodyColumns) await $.fs.write(sharedFile($, 'columns'), String(e.props.bodyColumns))
      drawnColumns = e.props.bodyColumns
    }

    // These start folded: being in the list opens them instead.
    const FOLDED_FIRST = new Set(['linksMore', 'allDone', 'doneMore'])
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
      if (row.link) await $.process.run(['open', row.link])
    }
    // Takes a waiting chat off the list until it has new activity.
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
      if (await sendTo(row, text.trim())) $.ui.toast(`Sent to ${cut(row.title, 40)}`)
      void readChats($)
    }
    const clearedAt = new Map(archived.map(a => [a.key, a.at]))
    const shown = all.filter(r => (clearedAt.get(`chat:${r.id}`) ?? -1) < r.lastActivityAt)
    // By name: by activity they would keep swapping places.
    const working = shown.filter(r => r.isRunning).sort((a, b) => a.title.localeCompare(b.title))
    const waiting = shown
      .filter(r => isWaiting(r, now))
      .sort((a, b) => b.lastActivityAt - a.lastActivityAt)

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
        <Text color={color}>● </Text>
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
    // Done chats quiet for 3 days, ready to archive.
    const stale = all.filter(r => !r.isRunning && /[–-]\s*done\s*$/i.test(r.title) && now - r.lastActivityAt > TIDY_MS)
    const tidy = async () => {
      if (!armed) {
        await $.state.set(tidyArmed, true)
        return
      }
      await $.state.set(tidyArmed, false)
      let moved = 0
      // Not the chat you are in: the app keeps that one open.
      for (const row of stale.filter(r => r.id !== myId)) {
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
        const { doneAt: _done, ...rest } = t
        return { ...f, tasks: [rest, ...f.tasks.filter(x => x.id !== t.id)], done: f.done.filter(x => x.id !== t.id) }
      })
    // Done, at the bottom: tasks, links and files together, the latest first.
    type DoneRow = { key: string; title: string; from: string; at: string; open?: string; undo: () => Promise<unknown>; drop: () => Promise<unknown> }
    const doneRows: DoneRow[] = [
      ...finished.map(t => ({ key: t.id, title: t.title, from: '', at: t.doneAt ?? '', undo: () => reopenTask(t), drop: () => removeTask(t) })),
      ...doneItems.map(d => ({ key: d.key, title: d.title, from: d.kind === 'link' ? ' link' : ' file', at: d.at, open: d.url, undo: () => reopenItem(d.key), drop: () => hideItem(d.key, d.url) })),
    ].sort((a, b) => b.at.localeCompare(a.at))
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
    // What goes with a task: its title, what you typed when you asked for it, and your note on it.
    const taskText = (t: Task) =>
      [t.handoff ? handoffPrompt(t.project) : `${t.title}${t.due ? ` (due ${t.due})` : ''}`, t.words, t.note].filter(Boolean).join('\n\n')
    const setNote = (t: Task, note: string) =>
      changeTasks($, f => ({
        ...f,
        tasks: f.tasks.map(x => {
          if (x.id !== t.id) return x
          const { note: _old, ...rest } = x
          return note.trim() === '' ? rest : { ...rest, note: note.trim() }
        }),
      }))
    // Sends it to the project's most recent chat, instead of a new one.
    const sendTask = async (t: Task, chat: SessionRow) => {
      if (await sendTo(chat, taskText(t))) $.ui.toast(`Sent to ${cut(chat.title, 40)}`)
      void readChats($)
    }
    // Opens a new chat with the task's text filled in; you press send. Antigravity's links can't
    // carry text, so there it is copied first.
    const takeTask = (t: Task, place: (typeof PLACES)[number]) =>
      openIn(place, taskText(t), (t.project && t.project !== 'No folder' ? projectDir(t.project) : undefined) ?? t.cwd)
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
    // A task you added: a new date replaces its deadline; emptied, it goes. Of one read from your
    // chats only the note is yours to change.
    const saveTask = async (t: Task, input: string) => {
      await $.state.set(editingTask, '')
      if (t.source !== 'you') return setNote(t, input)
      const split = splitTask(input)
      const tagged = pickProject(split.title, projects)
      const { text, due } = parseNote(tagged.text, now)
      await changeTasks($, f => ({
        ...f,
        tasks:
          text === ''
            ? f.tasks.filter(x => x.id !== t.id)
            : f.tasks.map(x => {
                if (x.id !== t.id) return x
                const { due: _due, note: _note, ...rest } = x
                return { ...rest, title: text, project: tagged.project ?? x.project, ...(split.note ? { note: split.note } : {}), ...(due ? { due } : {}) }
              }),
      }))
    }
    // Tasks sit under their project, the one with the nearest deadline or newest task first.
    const projectName = (t: Task) => (t.project && t.project !== 'No folder' ? t.project : 'Other')
    const taskGroups = new Map<string, Task[]>()
    for (const t of openTasks) taskGroups.set(projectName(t), [...(taskGroups.get(projectName(t)) ?? []), t])
    const foldGroup = (name: string) => changeView($, v => ({ taskFolds: flip(v.taskFolds, name) }))
    const moveTask = async (t: Task, project: string) => {
      await $.state.set(movingTask, '')
      await changeTasks($, f => ({ ...f, tasks: f.tasks.map(x => (x.id === t.id ? { ...x, project } : x)) }))
    }
    const taskRow = (t: Task) => {
      if (Input && editTaskId === t.id) {
        return (
          <Input
            key={`task:edit:${t.id}`}
            value={t.source === 'you' ? `${t.title}${t.due ? ` ${t.due}` : ''}${t.note ? `\n${t.note}` : ''}` : (t.note ?? '')}
            rows={4}
            submitLabel="save"
            autoFocus
            placeholder="Empty to remove"
            onSubmit={(value: string) => void saveTask(t, value)}
          />
        )
      }
      const days = daysLeft(t.due)
      const label = days === undefined ? '' : days < 0 ? ' late' : days === 0 ? ' today' : ` ${days}d`
      const title = cut(t.title, cols - 10 - label.length)
      const isOpen = openTaskId === t.id
      const row = (
        <Box key={`task:${t.id}`} paddingLeft={1}>
          <Text color={days !== undefined && days <= 3 ? 'red' : 'magenta'}>{isOpen ? '● ' : '○ '}</Text>
          <Box flexGrow={1} flexShrink={1} overflow="hidden">
            <Button
              key={`task:open:${t.id}`}
              plain
              onPress={() => $.state.set(openTask, isOpen ? '' : t.id)}
            >
              {title}
            </Button>
          </Box>
          {label !== '' && (
            <Text color={days !== undefined && days <= 3 ? 'red' : 'yellow'} bold={days !== undefined && days <= 3}>
              {label}
            </Text>
          )}
          <Button key={`task:done:${t.id}`} plain onPress={() => finishTask(t)}>
            {' ✓'}
          </Button>
          <Button key={`task:del:${t.id}`} plain dimColor onPress={() => removeTask(t)}>
            {' ✕'}
          </Button>
        </Box>
      )
      if (!isOpen) return row
      const lastChat = t.project && t.project !== 'No folder' ? latestChat(t.project) : undefined
      const typed = t.words && t.saidAt ? new Date(t.saidAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''
      return (
        <Box key={`task:box:${t.id}`} flexDirection="column">
          {row}
          <Box key={`task:info:${t.id}`} flexDirection="column" paddingLeft={3} marginBottom={1}>
            {title !== t.title && <Text bold>{t.title}</Text>}
            <Text dimColor>{'Do it in a new chat:'}</Text>
            <Box key="task:places" flexWrap="wrap" columnGap={3} marginBottom={1}>
              {PLACES.map(place => (
                <Box key={`task:place:${place.id}`} alignItems="center" columnGap={1}>
                  {Svg && <Svg source={place.logo} alt={place.name} width={16} height={16} />}
                  <Button key={`task:to:${place.id}`} plain onPress={() => takeTask(t, place)}>
                    {place.name}
                  </Button>
                </Box>
              ))}
            </Box>
            {t.words && t.source !== 'you' && <Text dimColor>{`You typed in ${APPS[t.source]}${typed && `, ${typed}`}:`}</Text>}
            {t.words &&
              cut(t.words, WORDS_SHOWN)
                .split('\n')
                .filter(line => line.trim() !== '')
                .map((line, i) => <Text key={`task:words:${i}`}>{line}</Text>)}
            {t.handoff && handoffOf(t.project)?.next && <Text dimColor italic>{cut(`↳ next: ${handoffOf(t.project)?.next ?? ''}`, cols * 2)}</Text>}
            {t.words && t.note && <Text dimColor>{'Your note:'}</Text>}
            {t.note &&
              cut(t.note, WORDS_SHOWN)
                .split('\n')
                .filter(line => line.trim() !== '')
                .map((line, i) => <Text key={`task:note:${i}`}>{line}</Text>)}
            {Input && (
              <Input
                // A new key empties the box once its text is added.
                key={`task:addnote:${t.id}:${(t.note ?? '').length}`}
                rows={2}
                submitLabel="add"
                placeholder="＋ Add a note or a list to this task"
                onSubmit={(value: string) => void (value.trim() !== '' && setNote(t, `${t.note ? `${t.note}\n` : ''}${value.trim()}`))}
              />
            )}
            <Box key="task:more" flexWrap="wrap" columnGap={3} marginTop={1}>
              {lastChat && (
                <Button key="task:send" plain dimColor onPress={() => sendTask(t, lastChat)}>
                  {cut(`➤ Send to ${lastChat.title}`, cols - 5)}
                </Button>
              )}
              {t.source !== 'you' && (t.url || t.source === 'antigravity') && (
                // Antigravity can't be told which chat to open, so its name is shown to look for.
                <Button key="task:chat" plain dimColor onPress={() => $.process.run(t.url ? ['open', t.url] : OPEN_ANTIGRAVITY)}>
                  {cut(t.url || !t.chat ? `↗ Original chat in ${APPS[t.source]}` : `↗ Antigravity: ${t.chat}`, cols - 5)}
                </Button>
              )}
              <Button key="task:copy" plain dimColor onPress={() => copy(taskText(t), 'Task')}>
                {'Copy'}
              </Button>
              {(t.source === 'you' || t.note) && Input && (
                <Button key="task:change" plain dimColor onPress={() => $.state.set(editingTask, t.id)}>
                  {t.source === 'you' ? 'Edit' : 'Edit note'}
                </Button>
              )}
              <Button key="task:move" plain dimColor onPress={() => $.state.set(movingTask, moving === t.id ? '' : t.id)}>
                {cut(`Project: ${projectName(t)}`, cols - 5)}
              </Button>
            </Box>
            {moving === t.id && (
              <Box key="task:projects" flexDirection="column">
                <Box key="task:projects:list" flexWrap="wrap" columnGap={2}>
                  {[...new Set([...taskGroups.keys(), ...projects])]
                    .filter(name => name !== projectName(t))
                    .map(name => (
                      <Button key={`task:project:${name}`} plain onPress={() => moveTask(t, name === 'Other' ? 'No folder' : name)}>
                        {cut(name, cols - 5)}
                      </Button>
                    ))}
                </Box>
                {Input && (
                  <Input key="task:project:new" placeholder="or type a new one" onSubmit={(value: string) => void (value.trim() !== '' && moveTask(t, cut(value.trim(), 40)))} />
                )}
              </Box>
            )}
          </Box>
        </Box>
      )
    }

    const taskGroup = (name: string, inGroup: Task[]) => {
      const isShut = foldedGroups.includes(name)
      const more = `tasksMore:${name}`
      const seenTasks = isFolded(more) ? inGroup.slice(0, TASKS_SHOWN) : inGroup
      const soonest = daysLeft(inGroup[0]?.due)
      return (
        <Box key={`taskgroup:${name}`} flexDirection="column">
          <Box key={`taskgroup:head:${name}`}>
            <Button key={`taskgroup:fold:${name}`} plain onPress={() => foldGroup(name)}>
              {`${isShut ? '▸' : '▾'} ${cut(name, cols - 12)}`}
            </Button>
            <Text dimColor>{` ${inGroup.length}`}</Text>
            {isShut && soonest !== undefined && soonest <= 3 && <Text color="red">{soonest < 0 ? ' late' : soonest === 0 ? ' today' : ` ${soonest}d`}</Text>}
          </Box>
          {!isShut && seenTasks.map(taskRow)}
          {!isShut && inGroup.length > TASKS_SHOWN && (
            <Button key={`fold:${more}`} plain dimColor onPress={() => fold(more)}>
              {`  ${isFolded(more) ? `▸ ${inGroup.length - TASKS_SHOWN} more` : '▾ Show fewer'}`}
            </Button>
          )}
        </Box>
      )
    }

    const plaudShown = plaudItems.filter(i => !taken.includes(i.key))

    return (
      <Box flexDirection="column">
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
          <Box key="tidy">
            <Button key="tidy:go" plain dimColor={!armed} onPress={() => tidy()}>
              {armed ? `Archive ${stale.length} done chat${stale.length === 1 ? '' : 's'}? Press again` : `🧹 Tidy up ${stale.length} done chat${stale.length === 1 ? '' : 's'}`}
            </Button>
            {armed && (
              <Button key="tidy:cancel" plain dimColor onPress={() => $.state.set(tidyArmed, false)}>
                {'  cancel'}
              </Button>
            )}
          </Box>
        )}
        {gap('gap:usage')}
        {header('tasks', 'Tasks', 'magenta', openTasks.length)}
        {!isFolded('tasks') && openTasks.length === 0 && <Text dimColor>{cut(`  ${whyNoTasks || 'No open tasks.'}`, cols)}</Text>}
        {!isFolded('tasks') && [...taskGroups.entries()].map(([name, inGroup]) => taskGroup(name, inGroup))}
        {!isFolded('tasks') &&
          Input &&
          (addBox === '' ? (
            // A real button with space around it, so it stands out from the rows of text.
            <Box key="task:foot" marginTop={1} paddingLeft={1}>
              <Button key="task:addOpen" variant="secondary" onPress={() => $.state.set(addingTask, 'open')}>
                {'＋ Add a task'}
              </Button>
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
                      {name === addProject ? `● ${name}` : name}
                    </Button>
                  ))}
                </Box>
              )}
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
                {(askMap[row.id]?.text ?? '') !== '' && (
                  <Text dimColor italic>{cut(`  ${askMap[row.id]?.text ?? ''}`, cols * 2)}</Text>
                )}
                {Input && (
                  <Input
                    key={`reply:${row.id}:${row.lastActivityAt}`}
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
          files.map(f => (
            <Box key={`file:${f.path}`}>
              <Box flexGrow={1} flexShrink={1} overflow="hidden">
                <Button key={`file:open:${f.path}`} plain onPress={() => $.process.run(['open', f.path])}>
                  {cut(f.name, cols - 8)}
                </Button>
              </Box>
              <Text dimColor> {ago(Date.parse(f.used), now)}</Text>
              <Button key={`file:done:${f.path}`} plain dimColor onPress={() => finishItem({ kind: 'file', key: f.path, title: f.name, url: f.path })}>
                {' ✓'}
              </Button>
            </Box>
          ))}

        {/* Everything ticked off, whichever list it came from. */}
        {doneRows.length > 0 && gap('gap:done')}
        {doneRows.length > 0 && header('allDone', 'Done', 'green', doneRows.length)}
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
      </Box>
    )
  })
}
