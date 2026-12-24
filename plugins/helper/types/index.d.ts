// v0.32: where the box at the bottom says a message belongs. kind: sure (one chat), unsure (2–3), new (none fits),
// reminder (v0.33: a note for you, no chat). picks name chats by id; verdict is your ✓ or ✗; fixed, after ✗, is what it
// should have been (a chat's title, 'reminder' or 'new'). v0.33: key tells items of one answer apart; taskId is the
// task an item came from ("sort my tasks"); newChat is the title it suggests for a new chat.
export type RoutePick = { id: string; why: string }
export type Route = { text: string; kind: 'sure' | 'unsure' | 'new' | 'reminder'; picks: RoutePick[]; project: string; at: number; verdict?: 'right' | 'wrong'; key?: string; taskId?: string; newChat?: string; fixed?: string }

export type SessionRow = {
  id: string
  title: string
  project: string
  isRunning: boolean
  lastActivityAt: number
  // v0.46: the app's own mark: finished and not read yet, or a question or approval waits for you.
  // background: its reply is over, but something it started still runs.
  mark?: 'unread' | 'needs_input' | 'background'
  link?: string
  prNumber?: number
  prState?: string
  cwd?: string
  groupId?: string
}

// chat: the session started for this step from the panel.
export type CheckItem = { text: string; done: boolean; help?: boolean; chat?: string }
export type CheckProject = {
  name: string
  status: 'urgent' | 'help' | 'active' | 'parked'
  summary: string
  due?: string
  // 'sticky' when the project came from the desktop sticky note.
  source?: string
  // The project folder a sticky-note item belongs to, so clicking it opens that project's chat.
  link?: string
  // Free-text notes written in the panel.
  notes?: string
  items: CheckItem[]
}
export type GitHealth = { dirty: number; ahead: number; branch: string }
export type ArchiveEntry = { key: string; label: string; at: number }
// A note from before v0.24, when they had their own section; due is YYYY-MM-DD.
// project: the chat folder or group it belongs to; sent: the chat it was sent to.
export type Note = { id: string; text: string; due?: string; done: boolean; at: number; project?: string; sent?: string; handoff?: boolean }
// One plan limit as the usage card shows it.
export type UsageWindow = { label: string; percentUsed: number; resetsIn: string }
// The last thing a waiting chat said, for the chat activity it was read at.
// list: every question still open there, oldest first; at and text are the latest one's.
export type Ask = { at: number; text: string; list?: string[] }
// A due date read from a course outline.
export type Due = { title: string; course: string; due: string; file: string }
// A Calendar event today or tomorrow; times are ISO.
export type CalEvent = { title: string; start: string; end: string; allDay: boolean; calendar: string; id: string }
// An action item from a Plaud recording's summary.
export type PlaudItem = { key: string; text: string; recording: string }
// A document you used recently; used is ISO.
// from: the app whose chat worked on it; none for one you opened yourself.
export type RecentFile = { path: string; name: string; used: string; from?: string }
// A page you can open: a Claude artifact, a running local server or a GitHub Pages site; at is ISO.
// space: a Hugging Face Space; chatgpt: a published ChatGPT site; site: a repo's homepage or a link you added yourself.
export type LinkRow = { kind: 'artifact' | 'localhost' | 'pages' | 'space' | 'site' | 'chatgpt'; title: string; url: string; at: string; detail?: string; mine?: boolean }
// A Codex chat: running, finished, or finished on a question for you (asks, with the question in last).
export type CodexChat = { id: string; title: string; project: string; cwd: string; at: string; state: 'running' | 'asks' | 'done'; last: string; url: string }
// A project folder's HANDOFF.md: its next step and when it was written.
export type Handoff = { next: string; at: string }
// One line in the Tasks list; due is YYYY-MM-DD. group: the project (or the lone chat) it was read from;
// none for a task you added yourself. url opens the chat it came from; words is what you typed there,
// at saidAt. Antigravity can't open a chat by link, so chat is its title there. cwd is its folder.
// note is what you wrote on it yourself; handoff: it picks a project up from its HANDOFF.md.
// doneAt is when you ticked it off.
export type AppChat = { id: string; title: string; project: string; cwd?: string; at: string }
export type Task = { id: string; title: string; project: string; due?: string; source: 'claude' | 'codex' | 'antigravity' | 'chatgpt' | 'you'; url?: string; chat?: string; cwd?: string; group?: string; at: string; words?: string; note?: string; handoff?: true; edited?: true; saidAt?: string; doneAt?: string; goes?: Goes; why?: 'asks' | 'stopped'; ask?: string; mine?: true; keep?: true; auto?: true; askAt?: string; labels?: string[]; next?: string; ai?: WithAi; notAi?: string }
// v0.41: the chat that has a task you wrote, whoever sent it there; at: when it got it; ended: when it finished. sent: the
// panel sent it, but it isn't in the chat's log yet. notAi: you said no chat has it; what was sent before then is ignored.
export type WithAi = { chat: string; title: string; at: string; state: 'sent' | 'working' | 'asks' | 'stopped' | 'finished'; ended?: string }
// v0.38, askAt: this is a question a chat asked you then; labels: its answer buttons; next: what you wrote instead of an answer.
// v0.35, for a task read from a chat: why it is still open and what the chat asks; mine: something you said you must do
// yourself. keep: you brought it back from Done, so it stays. auto: it went to Done by itself, as its chat finished it.
// v0.34: the chat a task goes to, found by itself ('auto') or picked by you. picks as in Route; a Codex chat's id is
// "codex:<id>". sentAt: when you sent it there.
export type Goes = { kind: Route['kind']; picks: RoutePick[]; newChat?: string; by: 'auto' | 'you'; at: number; sentAt?: number }
// data/tasks.json: the tasks, what each group's chats said when last read, the time of the newest
// message read in each group (only messages after it are read again; "antigravity|<group>" for its Antigravity chats), tasks you removed and tasks you finished.
export type TaskFile = { tasks: Task[]; groups: Record<string, string>; readTo: Record<string, string>; removed: Record<string, string[]>; done: Task[] }
// What you folded, hid or ticked off in the panel (hiddenLinks holds files too, by path); kept in data/shared/view.json for every chat.
export type View = { folded: string[]; taskFolds: string[]; archive: ArchiveEntry[]; hiddenLinks: string[]; plaudTaken: string[]; doneItems: DoneItem[]; credits?: 'out' | 'back' | '' }
// v0.37, credits: 'out' while Claude's limit is used up, 'back' once it reset and notes wait to be sent.
// A link or recent file you ticked off. key: what it is known by in its list; url: what opens it.
export type DoneItem = { kind: 'link' | 'file'; key: string; title: string; url: string; at: string }
// Everything the panel shows that every chat shows alike; data/shared/ keeps it.
export type Panel = {
  sessions: SessionRow[]
  error: string
  asks: Record<string, Ask>
  usage: UsageWindow[]
  // Why the usage meter is missing, when it is.
  usageNote: string
  coming: Due[]
  codex: CodexChat[]
  // v0.36: Antigravity and ChatGPT chats, as places a task can go. id: "antigravity:<id>" or "chatgpt:<id>".
  appChats: AppChat[]
  // Percent of Codex's own limit, from its logs; -1 while unknown.
  codexUsed: number
  handoffs: Record<string, Handoff>
  plaud: PlaudItem[]
  plaudNote: string
  recent: RecentFile[]
  links: LinkRow[]
  // Why there are no tasks, while there are none.
  tasksNote: string
  view: View
  tasks: Task[]
  doneTasks: Task[]
  prompts: string[]
  // Changes as time passes, so the times shown ('5m') are drawn again.
  minute: number
}
export type Checklist = { updated: string; projects: CheckProject[] }

declare module 'claude-code' {
  interface PluginState {
    'helper': {
      seen: Record<string, number>
      expanded: string[]
      favourites: string[]
      query: string
      notes: Record<string, string>
      addingTask: string
      showToday: boolean
      checklist: Checklist
      panel: Panel
      here: string
      git: Record<string, GitHealth>
      history: string[]
      readUndo: { seen: Record<string, number>; keys: string[] }[]
      ticked: string[]
      newProject: string
      today: CalEvent[]
      calDay: string
      calWeek: number
      calNote: string
      addingPrompt: boolean
      tidyArmed: boolean
      clearArmed: boolean
      addingLink: boolean
      openTask: string
      movingTask: string
      route: Route | null
      goingTask: string
      fixingTask: string
      againTask: string
      goingBusy: string
    }
  }
}
