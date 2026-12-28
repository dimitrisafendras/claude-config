import type { EngineInterface, Register, Timer } from 'claude-code'
import { autoMergeDecision, isRuleBlockOnly, isSuperseded, type MergePr, type Method } from './merge-rules.js'

// ci-watch: keeps a watch list of pull requests in $.store, polls each one
// with `gh pr view` on a $.clock timer, and starts a turn ($.prompt.submit)
// when a PR turns red or conflicts (or is green with auto-merge on).
//
// Option `fix_turns` (plugin.json `userConfig`, default `on`): with `off`, a
// red or conflicted PR gets a toast and a notification and no turn. Use `off`
// when another watcher (the desktop app's Auto-fix) already starts the fix, so
// that two watchers do not act on one PR. The green path does not change.
//
// Option `loop` (default `on`): the lane loop with no person in it.
// - Fix tries: each automatic fix turn (red CI, conflict) counts in the store,
//   at most 40 for each PR. The turn text says "fix try N of 40". The same red
//   checks again do not stop the tries: the turn then asks for another approach.
//   A failed deploy has its own count, at most 3, because each of its tries
//   merges and deploys a follow-up PR. One more failure than the limit starts
//   one last turn: stop, write a decision record, mark the ticket needs-you.
// - Merge: a green PR with auto-merge on gets a merge turn (the `merge-when-green` skill).
//   A refused `gh pr merge` (a repo rule, a deny rule) gets a note: final, write a decision record.
// - Deploy watch: a merged PR stays on the list. ci-watch polls
//   `gh run list --commit <sha>` for a deploy workflow run. Success starts a
//   verify turn (the `deploy` skill on staging), failure a fix try on a
//   follow-up PR. No deploy run in 20 minutes: straight to close and clean.
// - Close and clean: when the verify turn ends, one turn closes the ticket and
//   removes the lane worktree and branch (the `cleanup` skill rules). ci-watch
//   saves the phase `verify` before the verify turn starts, so `turn.start` can
//   record the turn. No end of the verify turn in 30 minutes: the close turn
//   starts with "not verified" and one decision record.
// - Limits: at most 1000 automatic turns a day (local midnight resets the
//   count). At the cap ci-watch stops and writes one decision record.
//   A prompt that another mod drops (for example the shared cap of
//   memory-governor) is no turn: the count goes back and the event waits.
// With `off`, ci-watch acts as before the loop (0.2.x).
//
// One owner: one PR gives its turns (fix, merge, hold, verify, close) to one session only.
// The first watch of a PR is its owner. A watch that another session adds later is a standby:
// it polls nothing and starts no turn. When two owner watches of one PR are alive (two adds at
// the same moment, or entries from before 0.9.0), the one added later makes itself a standby
// before it polls. A standby becomes the owner when the owner watch is gone (the owner removed
// it, or finished the loop), or through the lease when the owner session ended.
//
// Lease: each watch entry has `leaseUntil`, which its session renews at each
// poll. When a session ends, its lease runs out. Then a session with a reason to own
// the watch adopts the entry at its start or at its next poll: a session that watches
// the PR already (a standby), or a session whose working folder is the folder of the
// ended session. A session that is only in the same repo does not adopt it. The adopter
// writes a claim on the entry, reads it again at least one minute later, and moves the
// entry only when the claim is still its own. The entry keeps its fix-try count
// and its phase. An entry with no lease (from before 0.7.0) is not adopted.
//
// Open PRs only: ci-watch adds no watch for a PR that is merged or closed (a CI wait
// command, a push or an add in a branch whose PR merged long ago). A PR that it sees
// merged or closed at its first poll leaves the list with no deploy watch and no turn.
// The deploy watch, the verify turn and the close turn are only for a PR that ci-watch saw open.
//
// Option `flakyChecks` (default empty): known flaky checks, for example
// `owner/name: e2e*, smoke; owner/*: flaky-*` (`*` is any text; a pattern with no
// repo applies to every repo). When the only red checks of a PR all match,
// ci-watch runs `gh run rerun <run id> --failed` one time for each head commit.
// It starts no turn and counts no fix try. The same red on the same commit
// again goes the normal fix-try way.
//
// Decision records: ci-watch writes them itself with
// `bash ~/.claude/decisions.sh add ...` and tells the model the id. When the
// script is missing or fails, the turn text has the record as JSON, as before.
// Events: one JSON line for each step in ~/.claude/autonomy/events.jsonl
// ({ ts, src: "ci-watch", event, repo, pr, session, detail }). A failed write
// never stops a hook.
//
// Option `autoMerge` (default true): ci-watch merges the user's own PRs by itself when CI
// turns green, so nobody types "merge N when green". There is one rule for every repo and no rule
// file. On green it runs the pure check `autoMergeDecision` (merge-rules.ts): kill switch off, the
// PR is by you (`gh api user`) and not a draft, every check finished and passed (at least one
// check), mergeStateStatus CLEAN, no requested changes, no production release, and the repo
// allows a merge method (`gh repo view`; squash first). All hold: a turn runs the
// `merge-when-green` steps (read the repo's CLAUDE.md and AGENTS.md for a merge rule that needs a
// person, then squash and delete the branch). One fails: no merge, and a toast and the status
// line say why (a PR with auto-merge asked for on it gets a turn that says why too). When only a
// branch rule of the repo blocks the merge (mergeStateStatus BLOCKED, for example a required
// review), ci-watch still does not merge: one turn for each head commit applies the merge rule of
// the repo's own CLAUDE.md and AGENTS.md, or holds when they have none. A hold that did not change
// (same head commit, same reasons) says nothing a second time. With false,
// only a PR with auto-merge asked for (`/ci-watch auto-merge <pr> on`, the tool's `auto_merge`)
// is a candidate, under the same check. `/ci-watch auto-merge <pr> off` keeps one PR out.
// The permission check of the real `gh pr merge` call is not answered here: it is the person's own
// settings that allow or ask.
//
// Kill switch: when ~/.claude/autonomy.off exists, ci-watch starts no turn and
// says nothing, with either value of `loop`. The event waits: when the file
// goes, the next poll acts on it.
//
// Interop: the tool `mcp__ci-watch__watch` (input `{ pr, cwd?, auto_merge?,
// follows? }`) adds a PR. The model can call it, and another mod calls it with
// `$.tool.call({ tool: 'mcp__ci-watch__watch', pr })`.

type $T = EngineInterface

/** The line goes to ~/.claude/status-lines/ci-watch.txt for the status-pane mod, not under the prompt. */
async function lineOut($: $T, text: string | undefined): Promise<void> {
  {
    try {
      const home = ((await $.env.get('HOME')) || (await $.env.get('USERPROFILE')) || '').split('\\').join('/').replace(/[/]+$/, '')
      if (!home) return
      const dir = `${home}/.claude/status-lines`
      await $.process.run(['mkdir', '-p', dir], { timeoutMs: 5000 })
      await $.fs.write(`${dir}/ci-watch.txt`, text ?? '')
    } catch {
      // A missing line is cosmetic.
    }
  }
}

// Set from the `fix_turns` and `loop` options when the module loads.
let fixTurns = true
let loopOn = true
let autoMergeOn = true
/** Repos that the option autoMerge leaves alone (option autoMergeSkip). `owner/*` is every repo of an owner. */
let autoMergeSkip: string[] = []
/** Known flaky checks (option flakyChecks). */
let flaky: FlakyRule[] = []
/** What the model is told the watch does, for the option's value. */
const effect = () =>
  fixTurns
    ? 'starts a turn when CI changes'
    : 'reports red CI and conflicts with a notification (it starts no fix turn; another watcher does the fix)'

const TOOL = 'mcp__ci-watch__watch'
const BASE_MS = 90_000
const MAX_MS = 600_000
const PRUNE_MS = 14 * 24 * 3600 * 1000
const KEY_PREFIX = 'watch/'
const PR_FIELDS =
  'statusCheckRollup,mergeable,mergeStateStatus,state,reviewDecision,url,title,baseRefName,mergeCommit,isDraft,author,headRefName,headRefOid,labels'
const RUN_FIELDS = 'databaseId,status,conclusion,workflowName,name,url'
export const MAX_TRIES = 40
/** Fix tries for a failed deploy: each one merges and deploys a follow-up PR, so the limit is low. */
export const MAX_DEPLOY_TRIES = 3
export const DAY_CAP = 1000
const DEPLOY_GRACE_MS = 20 * 60_000
/** The verify turn has this long to end, from the time ci-watch asked for it. */
export const VERIFY_MS = 30 * 60_000
/** A watch entry with no poll of its session for this long can be adopted. Longer than MAX_MS. */
export const LEASE_MS = 15 * 60_000
/** An adopter reads its claim again after at least this long before it moves the entry. */
const CLAIM_SETTLE_MS = 60_000
/** A claim that its session did not complete in this long is void. */
const CLAIM_TTL_MS = 10 * 60_000
const DECIDE_MS = 24 * 3600 * 1000
const OFF_FILE = '.claude/autonomy.off'
const DECISIONS_SCRIPT = '.claude/decisions.sh'
const EVENTS_DIR = '.claude/autonomy'
const DAY_KEY = 'loop/day'
const DECISIONS_KEY = 'loop/decisions'
const DEPLOY_RE = /deploy|staging/i

export type Verdict = 'pending' | 'green' | 'red' | 'conflict' | 'merged' | 'closed'

type Entry = {
  sessionId: string
  repo: string
  number: number
  url: string
  title?: string
  verdict?: Verdict
  signature?: string
  /** true: auto-merge asked for on this PR. false: kept out of the option autoMerge. Absent: the option decides. */
  autoMerge?: boolean
  /** Why ci-watch held back the merge at the last green, for the status line and the list. */
  hold?: string
  /** True after ci-watch started the merge turn. */
  merging?: boolean
  addedAt: number
  checkedAt?: number
  /** Automatic fix turns started for this PR (red CI, conflict), at most MAX_TRIES. */
  tries?: number
  /** The failed checks at the last fix turn (sorted names), to see a try that changed nothing. */
  failedNames?: string
  /** Fix turns started for a failed deploy, at most MAX_DEPLOY_TRIES. A follow-up PR takes the count over. */
  deployTries?: number
  /** How many fix turns in a row started with the same failed checks as the turn before. */
  same?: number
  /** True after the last turn (stop, decision record): no more fix turns. */
  gaveUp?: boolean
  /** True after a repo rule or a permission rule refused the merge. */
  mergeRefused?: boolean
  /**
   * The loop stage. Absent or `ci`: CI is watched. `deploy`: merged, the deploy run of `sha` is watched.
   * `verify`: the verify turn started. `close`: the verify turn ended; the close-and-clean turn is next.
   * `handed`: a follow-up PR takes the deploy fix.
   */
  phase?: 'ci' | 'deploy' | 'verify' | 'close' | 'handed'
  sha?: string
  mergedAt?: number
  baseRefName?: string
  /** The id of the verify turn, from `turn.start`. */
  verifyTurn?: string
  /** When ci-watch asked for the verify turn. The close turn starts VERIFY_MS later at the latest. */
  verifyAskedAt?: number
  /** Until when the owner session holds the entry. Its poll renews it; after it another session may adopt the entry. */
  leaseUntil?: number
  /** The session that claimed the entry after its lease ran out, and when. */
  claimBy?: string
  claimAt?: number
  /** The session that held the entry before this session adopted it. */
  adoptedFrom?: string
  /** The head commit whose known flaky checks ci-watch ran again. */
  flakyRerunSha?: string
  /** The working folder of the session that holds the watch. A session in the same folder can adopt it. */
  cwd?: string
  /** True: another session owns the PR and gets its turns. This entry polls nothing and starts no turn. */
  standby?: boolean
  /** True: gh said that the PR was open when the watch was added. Only a PR that ci-watch saw open gets the deploy watch. */
  sawOpen?: boolean
  /** The head commit and the reasons of the last hold that ci-watch reported. The same hold is reported one time. */
  heldFor?: string
}

/** What the owner rule reads of a watch entry. */
export type Watch = { sessionId: string; repo: string; number: number; addedAt: number; leaseUntil?: number; standby?: boolean }

const isSamePr = (a: { repo: string; number: number }, b: { repo: string; number: number }) =>
  a.number === b.number && a.repo.toLowerCase() === b.repo.toLowerCase()
/** True while the session of the entry renews its lease. An entry with no lease (from before 0.7.0) is never alive. */
const isLive = (e: Watch, now: number) => typeof e.leaseUntil === 'number' && e.leaseUntil > now
/** The order of two watches of one PR: the one added first is first, and the session id decides a tie. */
const isFirst = (a: Watch, b: Watch) => (a.addedAt !== b.addedAt ? a.addedAt < b.addedAt : a.sessionId < b.sessionId)

/**
 * One PR has one owner: only the owner entry polls the PR and gets its turns. `all`: the watch entries of every
 * session. Every session computes the same answer from the same store, so two sessions never both own one PR.
 * - An owner entry stays the owner, unless a live owner entry of another session is first: then it is a standby.
 * - A standby stays a standby while another session has an owner entry. A live one has the turns. One whose lease
 *   ran out goes to a new owner through the claim of `adopt`, not here.
 * - With no owner entry left, the first live standby becomes the owner.
 */
export function roleOf(e: Watch, all: readonly Watch[], now: number): 'owner' | 'standby' {
  const peers = all.filter(o => o.sessionId !== e.sessionId && isSamePr(o, e) && typeof o.leaseUntil === 'number')
  const owners = peers.filter(o => !o.standby)
  if (!e.standby) return owners.some(o => isLive(o, now) && isFirst(o, e)) ? 'standby' : 'owner'
  if (owners.length > 0) return 'standby'
  return peers.some(o => isLive(o, now) && isFirst(o, e)) ? 'standby' : 'owner'
}

/** One line of the option flakyChecks: a repo (`owner/name`, `owner/*` or `*`) and its check name patterns. */
export type FlakyRule = { repo: string; patterns: string[] }

const FLAKY_REPO_RE = /^\s*([\w.-]+\/(?:[\w.-]+|\*)|\*)\s*:\s*(.*)$/

/** Reads the option flakyChecks: entries split by `;` or a new line, each `repo: pattern, pattern` or only patterns. */
export function parseFlaky(text: string): FlakyRule[] {
  const out: FlakyRule[] = []
  for (const part of text.split(/[;\n]+/)) {
    if (!part.trim()) continue
    const m = FLAKY_REPO_RE.exec(part)
    const repo = m?.[1] ? m[1].toLowerCase() : '*'
    const patterns = (m ? (m[2] ?? '') : part)
      .split(',')
      .map(p => p.trim())
      .filter(Boolean)
    if (patterns.length) out.push({ repo, patterns })
  }
  return out
}

const globRe = (p: string) => new RegExp(`^${p.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i')

/** True when a check of a repo is a known flaky check. */
export function isFlaky(rules: readonly FlakyRule[], repo: string, check: string): boolean {
  const r = repo.toLowerCase()
  return rules.some(
    x =>
      (x.repo === '*' || x.repo === r || (x.repo.endsWith('/*') && r.startsWith(x.repo.slice(0, -1)))) &&
      x.patterns.some(p => globRe(p).test(check)),
  )
}

/** A decision record of the shared contract: one JSON object. */
export type DecisionRecord = {
  id: string
  ticket: string | null
  question: string
  options: [string, string]
  default: string
  deadline: string
  reversible: boolean
}

type Run = {
  databaseId?: number
  status?: string
  conclusion?: string
  workflowName?: string
  name?: string
  url?: string
}

/** `state`: OPEN, MERGED or CLOSED, when a gh call for the ref gave it. */
type PrRef = { repo: string; number: number; url?: string; state?: string }

type Check = {
  __typename?: string
  name?: string
  context?: string
  workflowName?: string
  status?: string
  conclusion?: string
  state?: string
  detailsUrl?: string
  targetUrl?: string
  startedAt?: string
}

type PrView = MergePr & {
  statusCheckRollup?: Check[] | null
  mergeable?: string
  mergeStateStatus?: string
  state?: string
  reviewDecision?: string
  url?: string
  title?: string
  baseRefName?: string
  headRefOid?: string
  mergeCommit?: { oid?: string } | null
}

type Failed = { name: string; runId?: string; url?: string }

// Module state. A hot reload loses it; ensureStarted() rebuilds it lazily.
let sessionId: string | undefined
let timer: Timer | undefined
let intervalMs = BASE_MS
let isTicking = false
let allowPoll = false
let lastError: string | undefined
let myLogin: string | undefined
/** The bash to run scripts with. */
let bashBin: string | undefined
/** The last dropped prompt, so one drop gives one event and not one at each poll. */
let lastDrop: string | undefined

// ---------- parsing ----------

const URL_RE = /github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/
const SHORT_RE = /^([\w.-]+\/[\w.-]+)#(\d+)$/
const NUM_RE = /^#?(\d+)$/

export function parsePrSpec(spec: string): PrRef | { number: number } | undefined {
  const s = spec.trim()
  const u = URL_RE.exec(s)
  if (u?.[1] && u[2]) return { repo: u[1], number: Number(u[2]), url: `https://github.com/${u[1]}/pull/${u[2]}` }
  const r = SHORT_RE.exec(s)
  if (r?.[1] && r[2]) return { repo: r[1], number: Number(r[2]) }
  const n = NUM_RE.exec(s)
  if (n?.[1]) return { number: Number(n[1]) }
  return undefined
}

const isRef = (p: PrRef | { number: number } | undefined): p is PrRef => p !== undefined && 'repo' in p

function refOfUrl(url: string): PrRef | undefined {
  const u = URL_RE.exec(url)
  return u?.[1] && u[2] ? { repo: u[1], number: Number(u[2]), url } : undefined
}

const label = (r: { repo: string; number: number }) => `${r.repo}#${r.number}`
const keyOf = (owner: string, r: { repo: string; number: number }) =>
  `${KEY_PREFIX}${owner}/${label(r)}`

const FAIL = new Set(['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'ERROR'])
const PENDING_STATE = new Set(['PENDING', 'EXPECTED'])

export function verdictOf(pr: PrView): { verdict: Verdict; failed: Failed[]; pending: number } {
  const failed: Failed[] = []
  let pending = 0
  const checks = pr.statusCheckRollup ?? []
  for (const c of checks) {
    // A cancelled run that a newer run replaced is no check: the one rule of merge-rules.ts.
    if (isSuperseded(c, checks)) continue
    const name = c.name ?? c.context ?? 'check'
    const url = c.detailsUrl ?? c.targetUrl
    const runId = url ? /\/actions\/runs\/(\d+)/.exec(url)?.[1] : undefined
    if (c.__typename === 'StatusContext' || (c.state !== undefined && c.status === undefined)) {
      if (c.state && FAIL.has(c.state)) failed.push({ name, runId, url })
      else if (c.state && PENDING_STATE.has(c.state)) pending++
      continue
    }
    if (c.status !== undefined && c.status !== 'COMPLETED') pending++
    else if (c.conclusion && FAIL.has(c.conclusion)) failed.push({ name, runId, url })
  }
  const state = pr.state
  if (state === 'MERGED') return { verdict: 'merged', failed, pending }
  if (state === 'CLOSED') return { verdict: 'closed', failed, pending }
  if (pr.mergeable === 'CONFLICTING' || pr.mergeStateStatus === 'DIRTY')
    return { verdict: 'conflict', failed, pending }
  if (failed.length > 0) return { verdict: 'red', failed, pending }
  if (pending > 0) return { verdict: 'pending', failed, pending }
  return { verdict: 'green', failed, pending }
}

const TICKET_RE = /\b([A-Z][A-Z0-9]{1,9}-[0-9][0-9A-Za-z]*)\b/

/** The ticket id in a PR title (for example `[SN-12] Fix it` or `CU-86abc Fix it`), else null. */
export function ticketOf(title: string | undefined): string | null {
  return (title && TICKET_RE.exec(title)?.[1]) || null
}

const RUN_OK = new Set(['success', 'skipped', 'neutral'])

/**
 * The deploy state of a commit from its `gh run list` runs (newest first): the newest run of each workflow whose
 * name has "deploy" or "staging". `none` when there is no such run.
 */
export function deployOf(runs: readonly Run[]): { state: 'none' | 'pending' | 'success' | 'failure'; run?: Run } {
  const seen = new Set<string>()
  const deploys: Run[] = []
  for (const r of runs) {
    const wf = r.workflowName ?? r.name ?? ''
    if (!DEPLOY_RE.test(wf) || seen.has(wf)) continue
    seen.add(wf)
    deploys.push(r)
  }
  if (deploys.length === 0) return { state: 'none' }
  const pending = deploys.find(r => (r.status ?? '').toLowerCase() !== 'completed')
  if (pending) return { state: 'pending', run: pending }
  const failed = deploys.find(r => !RUN_OK.has((r.conclusion ?? '').toLowerCase()))
  if (failed) return { state: 'failure', run: failed }
  return { state: 'success', run: deploys[0] }
}

const pad = (n: number) => String(n).padStart(2, '0')
/** The local date of a time, `YYYY-MM-DD`: the key of the daily cap. */
export function dayOf(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
/** The next local midnight after a time, as an ISO string. */
export function nextMidnight(ms: number): string {
  const d = new Date(ms)
  d.setHours(24, 0, 0, 0)
  return d.toISOString()
}

// A CI wait loop: sleep with a gh status call, or a gh command that blocks.
export function isPollCommand(cmd: string): boolean {
  if (/\bgh\s+pr\s+checks\b[^\n;&|]*--watch\b/.test(cmd)) return true
  if (/\bgh\s+run\s+watch\b/.test(cmd)) return true
  return /\bsleep\b/.test(cmd) && /\bgh\s+(pr\s+(checks|view)|run)\b/.test(cmd)
}

// `cd <dir> && ...` or `git -C <dir> ...`: the directory the command ran in.
function dirOf(cmd: string): string | undefined {
  const cd = /^\s*cd\s+(?:"([^"]+)"|'([^']+)'|(\S+))\s*&&/.exec(cmd)
  if (cd) return cd[1] ?? cd[2] ?? cd[3]
  const c = /\bgit\s+-C\s+(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(cmd)
  if (c) return c[1] ?? c[2] ?? c[3]
  return undefined
}

// A PR named in a gh command: a URL, or a number with -R/--repo.
function prInCommand(cmd: string): PrRef | { number: number } | undefined {
  const u = URL_RE.exec(cmd)
  if (u?.[1] && u[2]) return { repo: u[1], number: Number(u[2]) }
  const n = /\bgh\s+pr\s+(?:checks|view|merge)\s+#?(\d+)\b/.exec(cmd)
  if (!n?.[1]) return undefined
  const r = /(?:-R|--repo)[\s=]+([\w.-]+\/[\w.-]+)/.exec(cmd)
  return r?.[1] ? { repo: r[1], number: Number(n[1]) } : { number: Number(n[1]) }
}

// ---------- gh ----------

/** The user's home folder: HOME, else USERPROFILE (Windows apps have no HOME), with `\` as `/`. */
async function homeDir($: $T): Promise<string | undefined> {
  const home = (await $.env.get('HOME')) || (await $.env.get('USERPROFILE'))
  return home ? home.replace(/\\/g, '/') : undefined
}

async function expand($: $T, dir: string | undefined): Promise<string | undefined> {
  if (dir === undefined) return undefined
  if (dir === '~' || dir.startsWith('~/')) {
    const home = await homeDir($)
    if (home) return home + dir.slice(1)
  }
  return dir
}

async function gh($: $T, args: string[], cwd?: string) {
  return $.process.run(['gh', ...args], { cwd, timeoutMs: 30_000 })
}

/**
 * The open PR of the branch in `cwd`. `gh pr view` with no number also gives a PR of the branch that merged or
 * closed long ago: that is no PR to watch, so the answer is undefined.
 */
async function prOfBranch($: $T, cwd?: string): Promise<PrRef | undefined> {
  const r = await gh($, ['pr', 'view', '--json', 'number,url,state,headRefName,headRepository'], cwd)
  if (r.exitCode !== 0) return undefined
  const j = JSON.parse(r.stdout) as { url?: string; state?: string }
  const ref = j.url && j.state === 'OPEN' ? refOfUrl(j.url) : undefined
  return ref ? { ...ref, state: 'OPEN' } : undefined
}

async function resolveRef($: $T, spec: string, cwd?: string): Promise<PrRef | string> {
  const p = parsePrSpec(spec)
  if (!p) return `ci-watch: cannot read "${spec}". Use a PR URL, owner/repo#N or N.`
  if ('repo' in p) return p
  const r = await gh($, ['pr', 'view', String(p.number), '--json', 'number,url,state'], cwd)
  if (r.exitCode !== 0) return `ci-watch: gh pr view ${p.number} failed: ${r.stderr.trim()}`
  const j = JSON.parse(r.stdout) as { url?: string; state?: string }
  const ref = j.url ? refOfUrl(j.url) : undefined
  if (!ref) return `ci-watch: gh pr view ${p.number} gave no PR URL.`
  return j.state ? { ...ref, state: j.state } : ref
}

/** The state of a PR (OPEN, MERGED, CLOSED): from the ref when gh gave it, else one `gh pr view`. Undefined: gh did not say. */
async function stateOf($: $T, ref: PrRef): Promise<string | undefined> {
  if (ref.state) return ref.state
  const r = await gh($, ['pr', 'view', String(ref.number), '-R', ref.repo, '--json', 'state'])
  if (r.exitCode !== 0) return undefined
  try {
    const state = (JSON.parse(r.stdout) as { state?: unknown }).state
    return typeof state === 'string' ? state : undefined
  } catch {
    return undefined
  }
}

/** The answer to an add of a PR that is merged or closed. */
const notOpenText = (ref: PrRef, state: string) => `ci-watch: ${label(ref)} is ${state.toLowerCase()}; ci-watch watches only an open PR.`

// ---------- store ----------

async function sessionOf($: $T): Promise<string> {
  if (sessionId === undefined) sessionId = await $.session.id()
  return sessionId
}

async function entries($: $T): Promise<Entry[]> {
  const s = await sessionOf($)
  const prefix = `${KEY_PREFIX}${s}/`
  const out: Entry[] = []
  for (const k of await $.store.keys()) {
    if (!k.startsWith(prefix)) continue
    const v = (await $.store.get(k)) as Entry | undefined
    if (v && typeof v.number === 'number') out.push(v)
  }
  return out
}

async function save($: $T, e: Entry) {
  await $.store.set(keyOf(e.sessionId, e), e)
}

async function entryOf($: $T, ref: { repo: string; number: number }): Promise<Entry | undefined> {
  return (await $.store.get(keyOf(await sessionOf($), ref))) as Entry | undefined
}

async function recordDecision($: $T, d: DecisionRecord) {
  const old = await $.store.get(DECISIONS_KEY)
  const list = Array.isArray(old) ? (old as DecisionRecord[]) : []
  await $.store.set(DECISIONS_KEY, [...list.filter(x => x.id !== d.id), d].slice(-20))
}

/** The watch entries of every session. */
async function allWatches($: $T): Promise<Entry[]> {
  const out: Entry[] = []
  for (const k of await $.store.keys()) {
    if (!k.startsWith(KEY_PREFIX)) continue
    const v = (await $.store.get(k)) as Entry | undefined
    if (v && typeof v.number === 'number' && typeof v.repo === 'string' && typeof v.sessionId === 'string') out.push(v)
  }
  return out
}

/** A folder path to compare: `/` for `\`, and no `/` at the end. */
const folderOf = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')

/** The working folder of this session, undefined when the engine does not say. */
async function folderHere($: $T): Promise<string | undefined> {
  try {
    const p = await $.session.cwd()
    return p ? folderOf(p) : undefined
  } catch {
    return undefined
  }
}

/**
 * Adds a watch. `isOpen`: gh said that the PR is open. When another session holds the owner watch of the PR, the new
 * watch is a standby: one PR has one owner. That also holds for an owner watch whose lease ran out: this session
 * then takes it over with its state through the claim of `adopt`.
 */
async function addWatch($: $T, ref: PrRef, isOpen = false): Promise<{ entry: Entry; isNew: boolean }> {
  const s = await sessionOf($)
  const k = keyOf(s, ref)
  const old = (await $.store.get(k)) as Entry | undefined
  if (old) return { entry: old, isNew: false }
  const now = await $.clock.now()
  const owner = (await allWatches($)).find(o => o.sessionId !== s && isSamePr(o, ref) && !o.standby && typeof o.leaseUntil === 'number')
  const here = await folderHere($)
  const entry: Entry = {
    sessionId: s,
    repo: ref.repo,
    number: ref.number,
    url: ref.url ?? `https://github.com/${ref.repo}/pull/${ref.number}`,
    addedAt: now,
    leaseUntil: now + LEASE_MS,
    ...(here ? { cwd: here } : {}),
    ...(owner ? { standby: true } : isOpen ? { sawOpen: true } : {}),
  }
  await save($, entry)
  await emit($, 'watch-added', entry, owner ? { standby: true, owner: owner.sessionId } : {})
  await showStatus($)
  return { entry, isNew: true }
}

/** What a watch does in this session, for the model: the owner gets the turns, a standby gets none. */
const does = (e: Entry) => (e.standby ? 'as a standby: another session watches this PR and gets its turns' : `and ${effect()}`)

/**
 * A standby entry holds no state of the PR (no verdict, no phase, no fix tries): only which PR it is, and the
 * auto-merge choice of its session. So a standby that becomes the owner reads the PR as for the first time, and a
 * PR that the old owner took to its end starts no second verify or close turn.
 */
const asStandby = (e: Entry): Entry => ({
  sessionId: e.sessionId,
  repo: e.repo,
  number: e.number,
  url: e.url,
  title: e.title,
  autoMerge: e.autoMerge,
  addedAt: e.addedAt,
  leaseUntil: e.leaseUntil,
  cwd: e.cwd,
  standby: true,
})

/** Sets an own entry to what the owner rule says (`roleOf`), and returns it. */
async function withRole($: $T, e: Entry, all: readonly Entry[], now: number): Promise<Entry> {
  const isStandby = roleOf(e, all, now) === 'standby'
  if (isStandby === (e.standby === true)) return e
  const next: Entry = isStandby ? asStandby(e) : { ...e, standby: undefined }
  await save($, next)
  const owner = all.find(o => o.sessionId !== e.sessionId && isSamePr(o, e) && !o.standby && isLive(o, now))
  await emit($, isStandby ? 'watch-standby' : 'watch-owner', next, isStandby ? { owner: owner?.sessionId ?? null } : {})
  return next
}

// ---------- lease ----------

/** Renews the lease of each own entry, and clears a claim of another session on it. */
async function renew($: $T, list: Entry[], now: number): Promise<Entry[]> {
  const out: Entry[] = []
  for (const e of list) {
    const n: Entry = { ...e, leaseUntil: now + LEASE_MS, claimBy: undefined, claimAt: undefined }
    await save($, n)
    out.push(n)
  }
  return out
}

/**
 * Adopts the owner entries of other sessions whose lease ran out. Only a session with a reason to own the watch
 * adopts it: a session that watches the PR already (a standby), or a session in the working folder of the ended
 * session. A session that is only in the same repo has no reason: it can be the lane of another ticket.
 * Two steps, so two sessions never both take one entry:
 * 1. Claim: write `claimBy` on the old entry. 2. At least CLAIM_SETTLE_MS later: read it again, and move the entry
 * to this session only when the claim is still this session's. A store write is atomic, so the last claim wins and
 * every other claimer sees that at its second read.
 */
async function adopt($: $T): Promise<void> {
  const me = await sessionOf($)
  const now = await $.clock.now()
  const mine = `${KEY_PREFIX}${me}/`
  const here = await folderHere($)
  const found: [string, Entry][] = []
  for (const k of await $.store.keys()) {
    if (!k.startsWith(KEY_PREFIX)) continue
    const v = (await $.store.get(k)) as Entry | undefined
    if (v && typeof v.number === 'number' && typeof v.repo === 'string') found.push([k, v])
  }
  for (const [k, v] of found) {
    if (k.startsWith(mine)) continue
    // An entry with no lease is from before 0.7.0: it is not adopted (the prune removes it after 14 days).
    if (typeof v.leaseUntil !== 'number' || v.leaseUntil > now) continue
    // A standby holds no watch: there is nothing to adopt (the prune removes it).
    if (v.standby) continue
    // Another session owns the PR and is alive (two owner entries from before 0.9.0): the ended entry only goes.
    if (found.some(([, o]) => o.sessionId !== v.sessionId && o.sessionId !== me && isSamePr(o, v) && !o.standby && isLive(o, now))) {
      await $.store.delete(k)
      continue
    }
    const own = await entryOf($, v)
    if (v.claimBy === me) {
      // This read is the second read: the claim was written at an earlier pass, at least CLAIM_SETTLE_MS ago.
      if (now - (v.claimAt ?? now) < CLAIM_SETTLE_MS) continue
      if (!own || own.standby) {
        // The new key first, then the old key goes: a stop between the two leaves a copy, never a loss.
        // The verify turn of the old session cannot end here, and a green PR gets its merge turn again.
        // A standby has no state of its own: it takes the state of the owner, and keeps its own auto-merge choice.
        const moved: Entry = {
          ...v,
          sessionId: me,
          leaseUntil: now + LEASE_MS,
          adoptedFrom: v.sessionId,
          cwd: here ?? v.cwd,
          claimBy: undefined,
          claimAt: undefined,
          verifyTurn: undefined,
          signature: undefined,
          merging: undefined,
          ...(own?.autoMerge !== undefined ? { autoMerge: own.autoMerge } : {}),
        }
        await save($, moved)
        await emit($, 'adopted', moved, { from: v.sessionId, phase: moved.phase ?? 'ci', tries: moved.tries ?? 0 })
        $.ui.toast(`ci-watch adopted ${label(moved)} from an ended session`)
      }
      await $.store.delete(k)
      continue
    }
    if (v.claimBy !== undefined && now - (v.claimAt ?? 0) < CLAIM_TTL_MS) continue
    // This session owns a watch of the PR already: the old entry only goes.
    if (own && !own.standby) {
      await $.store.delete(k)
      continue
    }
    // No watch of the PR here, and not the folder of the ended session: no reason to own it.
    if (!own && (here === undefined || v.cwd === undefined || folderOf(v.cwd) !== here)) continue
    await $.store.set(k, { ...v, claimBy: me, claimAt: now })
  }
}

// ---------- decisions and events ----------

/** The bash for the scripts. On Windows the bash on PATH can be WSL, so Git Bash comes first. */
async function bashOf($: $T, home: string): Promise<string> {
  if (bashBin) return bashBin
  const set = await $.env.get('CLAUDE_CODE_GIT_BASH_PATH')
  if (set) return (bashBin = set)
  if (/^[A-Za-z]:\//.test(home)) {
    const git = 'C:/Program Files/Git/bin/bash.exe'
    if (await $.fs.exists(git).catch(() => false)) return (bashBin = git)
  }
  return (bashBin = 'bash')
}

/** Appends one event line to ~/.claude/autonomy/events.jsonl. It never throws. */
async function emit($: $T, event: string, e?: { repo: string; number: number }, detail: Record<string, unknown> = {}): Promise<void> {
  try {
    const home = (await homeDir($))?.replace(/\/+$/, '')
    if (!home) return
    const line = JSON.stringify({
      ts: new Date(await $.clock.now()).toISOString(),
      src: 'ci-watch',
      event,
      repo: e?.repo ?? null,
      pr: e?.number ?? null,
      session: await sessionOf($),
      detail,
    })
    const r = await $.process.run(
      [await bashOf($, home), '-c', 'mkdir -p "$1" && printf "%s\\n" "$2" >> "$1/events.jsonl"', 'ci-watch-event', `${home}/${EVENTS_DIR}`, line],
      { timeoutMs: 5000 },
    )
    if (r.exitCode !== 0) lastError = `event ${event} not written: ${r.stderr.trim().slice(0, 200)}`
  } catch (err) {
    lastError = `event ${event} not written: ${String(err)}`
  }
}

/** The path of the decisions script, or undefined when it is not there. */
async function decisionsScript($: $T): Promise<string | undefined> {
  const home = (await homeDir($))?.replace(/\/+$/, '')
  if (!home) return undefined
  const path = `${home}/${DECISIONS_SCRIPT}`
  try {
    return (await $.fs.exists(path)) ? path : undefined
  } catch {
    return undefined
  }
}

/** A decision record and whether ci-watch wrote it with the decisions script. */
type Written = { rec: DecisionRecord; isWritten: boolean }

const isoSec = (iso: string) => iso.replace(/\.\d{3}Z$/, 'Z')

/**
 * The argv of `decisions.sh add` for a record, after the script path. `at`: the PR of the record. The script
 * writes it and `--src ci-watch` to the event, not into the record.
 */
function addArgs(d: DecisionRecord, at?: Ref): string[] {
  return [
    'add',
    '--id', d.id,
    ...(d.ticket ? ['--ticket', d.ticket] : []),
    '--question', d.question,
    '--option', d.options[0],
    '--option', d.options[1],
    '--default', d.default,
    '--deadline', isoSec(d.deadline),
    ...(d.reversible ? [] : ['--irreversible']),
    ...(at ? ['--repo', at.repo, '--pr', String(at.number)] : []),
    '--src', 'ci-watch',
  ]
}

/** Writes a decision record with `bash ~/.claude/decisions.sh add`. isWritten false: the script is missing or failed. */
async function writeRecord($: $T, rec: DecisionRecord, at?: Ref): Promise<Written> {
  try {
    const script = await decisionsScript($)
    const home = (await homeDir($))?.replace(/\/+$/, '')
    if (!script || !home) return { rec, isWritten: false }
    const r = await $.process.run([await bashOf($, home), script, ...addArgs(rec, at)], { timeoutMs: 15_000 })
    if (r.exitCode === 0) return { rec, isWritten: true }
    lastError = `decisions.sh add ${rec.id} failed: ${r.stderr.trim().slice(0, 200)}`
  } catch (err) {
    lastError = `decisions.sh add ${rec.id} failed: ${String(err)}`
  }
  return { rec, isWritten: false }
}

const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

/** The command line that writes a record, for a turn where only the model can tell if the record is needed. */
const addCommand = (d: DecisionRecord, at?: Ref) => `bash ~/${DECISIONS_SCRIPT} ${addArgs(d, at).map(a => (a.startsWith('--') || a === 'add' ? a : shq(a))).join(' ')}`

async function prune($: $T) {
  const now = await $.clock.now()
  for (const k of await $.store.keys()) {
    if (!k.startsWith(KEY_PREFIX)) continue
    const v = (await $.store.get(k)) as Entry | undefined
    if (!v || now - (v.checkedAt ?? v.addedAt ?? 0) > PRUNE_MS) await $.store.delete(k)
  }
}

// ---------- status ----------

async function showStatus($: $T) {
  const list = await entries($)
  if (list.length === 0) {
    await lineOut($, undefined)
    return
  }
  const counts = new Map<string, number>()
  for (const e of list) {
    // A standby does not poll: it has no state to show.
    if (e.standby) continue
    const v = e.phase === 'deploy' ? 'deploying' : e.phase === 'verify' || e.phase === 'close' ? 'verifying' : e.phase === 'handed' ? '' : (e.verdict ?? 'pending')
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
  }
  if (counts.size === 0) {
    await lineOut($, undefined)
    return
  }
  const order = ['red', 'conflict', 'pending', 'green', 'deploying', 'verifying']
  const parts = order.filter(v => counts.has(v)).map(v => `${counts.get(v)} ${v}`)
  let text = `ci ${parts.join(' · ')}`
  const merges = list
    .filter(e => !e.standby && e.verdict === 'green' && !e.phase && (e.merging || e.hold))
    .slice(0, 2)
    .map(e => (e.merging ? `${label(e)} merging` : `${label(e)} held: ${(e.hold ?? '').slice(0, 60)}`))
  if (merges.length) text += ` · ${merges.join(' · ')}`
  if (intervalMs > BASE_MS) text += ` · rate-limited, next in ${Math.round(intervalMs / 60_000)}m`
  await lineOut($, text)
}

// ---------- timer ----------

function schedule($: $T) {
  timer?.cancel()
  timer = $.clock.every(intervalMs, () => {
    void tick($).catch(err => {
      lastError = String(err)
    })
  })
}

async function ensureStarted($: $T) {
  await sessionOf($)
  if (timer === undefined) {
    const p = (await $.store.get(`allowPoll/${sessionId}`)) as boolean | undefined
    allowPoll = p === true
    schedule($)
  }
}

const isRateLimited = (stderr: string) => /rate limit|\b403\b|\b429\b/i.test(stderr)

async function backOff($: $T) {
  const next = Math.min(intervalMs * 2, MAX_MS)
  if (next !== intervalMs) {
    intervalMs = next
    schedule($)
  }
}

function failedText(e: Entry, failed: Failed[]): string {
  const names = failed.map(f => f.name).join(', ') || 'unknown'
  const runIds = [...new Set(failed.map(f => f.runId).filter((x): x is string => !!x))]
  const urls = [...new Set(failed.map(f => f.url).filter((x): x is string => !!x))]
  const fetch = runIds.length
    ? runIds.map(id => `\`gh run view ${id} --log-failed -R ${e.repo}\``).join(' and ')
    : '`gh pr checks ' + e.number + ' -R ' + e.repo + '`'
  let text = `ci-watch: ${label(e)} is red. Failed checks: ${names}. Fetch the failed log with ${fetch}, fix it, push.`
  if (urls.length) text += ` Runs: ${urls.slice(0, 5).join(' ')}`
  return text
}

// ---------- loop: gate, texts ----------

/** True when the kill switch file ~/.claude/autonomy.off exists. Fails closed: an error or no home is "off". */
async function isOff($: $T): Promise<boolean> {
  const home = await homeDir($)
  if (!home) return true
  try {
    return await $.fs.exists(`${home.replace(/\/+$/, '')}/${OFF_FILE}`)
  } catch (err) {
    lastError = `kill switch check failed: ${String(err)}`
    return true
  }
}

/** The one daily counter of automatic turns. `record`: where the cap record went (the script, or the store as before). */
type Day = { day: string; count: number; capped?: boolean; record?: 'script' | 'store' }

async function today($: $T): Promise<Day> {
  const day = dayOf(await $.clock.now())
  const old = (await $.store.get(DAY_KEY)) as Day | undefined
  return old?.day === day ? old : { day, count: 0 }
}

type Ref = { repo: string; number: number }

/** Takes one automatic turn of the daily cap. At the cap: false, and one decision record and one event for the day. */
async function takeTurn($: $T, e?: Ref): Promise<boolean> {
  if (!loopOn) return true
  const cur = await today($)
  if (cur.count < DAY_CAP) {
    await $.store.set(DAY_KEY, { ...cur, count: cur.count + 1 })
    return true
  }
  if (!cur.capped) {
    // The flag goes first: the cap writes its record one time, not one time for each held event.
    await $.store.set(DAY_KEY, { ...cur, capped: true })
    const now = await $.clock.now()
    const rec: DecisionRecord = {
      id: `ci-watch-cap-${cur.day}`,
      ticket: null,
      question: `daily cap reached: ci-watch started ${DAY_CAP} automatic turns today and starts no more. Go on today?`,
      options: ['wait until local midnight', 'reset the count now with /ci-watch reset-cap'],
      default: 'wait until local midnight',
      deadline: nextMidnight(now),
      reversible: true,
    }
    const w = await writeRecord($, rec, e)
    if (!w.isWritten) await recordDecision($, rec)
    await $.store.set(DAY_KEY, { ...cur, capped: true, record: w.isWritten ? 'script' : 'store' })
    await emit($, 'cap-reached', e, { cap: DAY_CAP, day: cur.day, record: rec.id })
    const text = `ci-watch: daily cap reached (${DAY_CAP} automatic turns). No more turns until midnight; /ci-watch list shows the decision record.`
    $.ui.toast(text)
    void $.ui.notify(text, { title: 'ci-watch' }).catch(() => undefined)
  }
  return false
}

/** Gives back one turn of the daily count, for a prompt that did not start a turn. */
async function giveBack($: $T): Promise<void> {
  if (!loopOn) return
  const cur = await today($)
  if (cur.count > 0) await $.store.set(DAY_KEY, { ...cur, count: cur.count - 1 })
}

/**
 * Starts one automatic turn, after the kill switch and the daily cap. False when it started none: a gate held it,
 * or `$.prompt.submit` did not take the prompt (another mod dropped it, or it failed). Then the count goes back and
 * the caller keeps the event for the next poll. The text can be a function: it runs only after the gates, so a
 * decision record in it is written only for a turn that starts.
 */
async function startTurn($: $T, text: string | (() => Promise<string>), e?: Ref): Promise<boolean> {
  if (await isOff($)) return false
  if (!(await takeTurn($, e))) return false
  let why: string | undefined
  try {
    const body = typeof text === 'string' ? text : await text()
    const r = (await $.prompt.submit({ text: body })) as unknown as { drop?: unknown } | undefined
    if (r && typeof r.drop === 'string') why = r.drop || 'dropped'
  } catch (err) {
    why = `submit failed: ${String(err)}`
  }
  if (why === undefined) {
    lastDrop = undefined
    return true
  }
  await giveBack($)
  lastError = `a prompt was not taken: ${why.slice(0, 200)}`
  const key = `${e ? label(e) : ''}:${why}`
  if (key !== lastDrop) {
    lastDrop = key
    await emit($, 'prompt-dropped', e, { reason: why.slice(0, 300) })
  }
  return false
}

function record(e: Pick<Entry, 'repo' | 'number' | 'title'>, kind: string, question: string, options: [string, string], now: number, reversible = true): DecisionRecord {
  return {
    id: `ci-watch-${e.repo.replace(/[^\w.-]/g, '-')}-${e.number}-${kind}`,
    ticket: ticketOf(e.title),
    question,
    options,
    default: options[0],
    deadline: new Date(now + DECIDE_MS).toISOString(),
    reversible,
  }
}

const nextNote = (text: string) => ` Write \`next\` on the ticket row: "${text.slice(0, 90)}".`

/** The needs-you part of a turn: the id of the record that ci-watch wrote, or the record itself when it could not. */
const needsYou = (w: Written, next: string) =>
  (w.isWritten
    ? ` ci-watch wrote the decision record ${w.rec.id} with ~/${DECISIONS_SCRIPT} (default "${w.rec.default}" at ${isoSec(w.rec.deadline)}). Name the id ${w.rec.id} in the ticket and in your report.`
    : ` ci-watch could not write the decision record (~/${DECISIONS_SCRIPT} is missing or failed). Write this decision record (one JSON object) in the ticket and in your report: ${JSON.stringify(w.rec)}`) +
  ` Mark the ticket needs-you.${nextNote(next)}`

/** Writes the record, then gives the needs-you part of the turn. */
const decide = async ($: $T, rec: DecisionRecord, at: Ref, next: string) => needsYou(await writeRecord($, rec, at), next)

/**
 * The needs-you part for a record that only the model can tell is needed (a refused merge, a failed verify): the
 * command that writes it with the script, or the record itself when the script is not there.
 */
const ifNeeded = (rec: DecisionRecord, at: Ref, hasScript: boolean, next: string, lead = 'Then') =>
  (hasScript
    ? ` ${lead} write the decision record with \`${addCommand(rec, at)}\` and name the id ${rec.id} in the ticket and in your report.`
    : ` ${lead} write this decision record (one JSON object) in the ticket and in your report (~/${DECISIONS_SCRIPT} is missing): ${JSON.stringify(rec)}`) +
  ` Mark the ticket needs-you.${nextNote(next)}`

/** The lessons file of a repo: one local log of CI failures and their fixes, read before each fix try. */
export const lessonsFile = (repo: string) => `~/.claude/ci-lessons/${repo.replace(/[^\w.-]/g, '-')}.md`

/** What each fix try does with the lessons file, and how a later try starts with a clean context. */
function lessonsText(e: Entry, n: number): string {
  const file = lessonsFile(e.repo)
  const first =
    ` Before the fix: read ${file} when it exists, then read the failed log, and only then name a cause.` +
    ` After the push: add one entry to ${file} (date, PR, symptom, cause, fix; make the folder when it is not there).`
  if (n < 2) return first
  return (
    first +
    ` The fix before this one did not work: do this try in a fresh subagent (the Agent tool, not a fork).` +
    ` Give it the failed log, the lessons file and one line for each earlier try with why it failed. Do not give it this conversation.`
  )
}

/** The same red checks at two fix turns in a row or more: the turn must not do the same fix again. */
const repeatText = (same: number): string =>
  same >= 2
    ? ` The same checks failed at ${same + 1} turns in a row, so the cause is not found yet. Do not do an earlier fix again: reproduce the failure first, then use another approach.` +
      ` Never skip, weaken or delete a check or a test to make it green.`
    : ''

function fixText(e: Entry, base: string, n: number, same = 0): string {
  return `${base} This is fix try ${n} of ${MAX_TRIES} for ${label(e)}.${repeatText(same)}${lessonsText(e, n)}${nextNote(`CI watch: fix try ${n} of ${MAX_TRIES}`)}`
}

async function stopText($: $T, e: Entry, why: string, now: number): Promise<string> {
  const rec = record(e, 'fix-tries', `${label(e)} is still ${why} after ${MAX_TRIES} automatic fix tries. How to go on?`, ['a person fixes it', 'close the PR'], now)
  return (
    `ci-watch: ${label(e)} is ${why} again after ${MAX_TRIES} automatic fix tries. Stop fixing it: make no more fix commits.` +
    (await decide($, rec, e, `waits for a decision: ${why} after ${MAX_TRIES} fix tries`))
  )
}

/**
 * The merge turn: every auto-merge condition held, so the model runs the merge-when-green steps now. `hasScript`:
 * the decisions script is there, so the turn names its command for a refused merge.
 */
export function mergeText(e: Pick<Entry, 'repo' | 'number' | 'title'>, method: Method, now: number, loop: boolean, hasScript = false): string {
  const head =
    `ci-watch: ${label(e)} is green and clean, and every auto-merge condition holds` +
    ` (your PR, not a draft, all checks passed, mergeStateStatus CLEAN, no requested changes, no production release, ${e.repo} allows --${method}).` +
    ` Run the \`merge-when-green\` skill steps for it now, with no question to the user:` +
    ` 1. Read the PR once with \`gh pr view ${e.number} -R ${e.repo} --json isDraft,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup\`; if it is no longer green and clean, stop and say why.` +
    ` 2. Read the repo's CLAUDE.md and AGENTS.md for a merge rule that needs a person; if there is one, stop and name it.` +
    ` 3. Run exactly \`gh pr merge ${e.number} -R ${e.repo} --${method} --delete-branch\`, as one Bash call. Never add --admin. Read the result in a second call.` +
    ` If a repo rule or a permission rule refuses the merge, the refusal is final: say so, do not retry and do not work around it.`
  if (!loop) return head
  const rec = record(e, 'merge-refused', `a repo rule or a permission rule refused the merge of ${label(e)}. How to go on?`, ['a person merges it', 'leave it open'], now)
  return (
    head +
    ' When ci-watch sees the refusal, it writes the decision record itself and says so.' +
    ifNeeded(rec, e, hasScript, 'waits for a decision: merge refused', 'If no ci-watch note says so,') +
    ` If the merge passes, write \`next\`: "deploy check: ci-watch watches the deploy".`
  )
}

/** The turn for a PR with auto-merge asked for on it, when a rule holds the merge back. `needs`: the needs-you part. */
export function holdText(e: Pick<Entry, 'repo' | 'number' | 'title'>, reasons: readonly string[], needs?: string): string {
  const head =
    `ci-watch: ${label(e)} is green, but ci-watch does not merge it: ${reasons.join('; ')}.` +
    ' Do not merge it and do not work around the rule. Say why in one line.'
  return needs === undefined ? head : head + needs
}

/**
 * The turn for a green PR that only a branch rule of the repository blocks (mergeStateStatus BLOCKED). ci-watch
 * does not merge it. The repository's own files or a standing yes of the user decide: the model applies that rule, or holds.
 */
export function ruleText(e: Pick<Entry, 'repo' | 'number' | 'title'>, needs?: string): string {
  const head =
    `ci-watch: ${label(e)} is green (your PR, not a draft, all checks passed, no conflict, no requested changes),` +
    ` but mergeStateStatus is BLOCKED: a branch rule of ${e.repo} (for example a required review) holds the merge, so ci-watch does not merge it.` +
    ` The repository's own files, or a standing yes of the user for admin merges in the active profile, decide. Do these steps now, with no question to the user:` +
    ` 1. Read the PR once with \`gh pr view ${e.number} -R ${e.repo} --json headRefOid,isDraft,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup\`; if it is no longer green, stop and say why.` +
    ` 2. Read the repo's CLAUDE.md and AGENTS.md for the merge rule of a pull request that you deliver.` +
    ` 3. If those files permit you to merge a PR in this state, do every gate that they name first (for example a required review).` +
    ` Then run exactly the merge command that they name, with the head commit of step 1, as one Bash call. Add no flag that the files do not name. Read the result in a second call.` +
    ` 4. If the files have no such rule, a standing yes for admin merges in your instructions can permit it: only when it covers this repo and this PR, its gates are done, and the missing review is the one block (read the review threads and `+
    `\`gh pr checks ${e.number} -R ${e.repo} --required\` first: no open thread, no missing check). Then run the command that it names, with the head commit of step 1.` +
    ` 5. If neither permits it, or a gate is not done and you cannot do it, do not merge and do not work around the branch rule. Say why in one line.` +
    ` If a repo rule or a permission rule refuses the merge, the refusal is final: say so, do not retry and do not work around it.`
  return needs === undefined ? head : head + needs
}

/** The decision record of a held merge. */
const heldRecord = (e: Pick<Entry, 'repo' | 'number' | 'title'>, reasons: readonly string[], now: number) =>
  record(e, 'merge-held', `ci-watch held back the merge of ${label(e)}: ${reasons[0] ?? 'a rule failed'}. How to go on?`, ['a person merges it', 'leave it open'], now)

/** Finds the verify turn by its text: "ci-watch: verify owner/name#N on staging". */
export const VERIFY_RE = /ci-watch: verify ([\w.-]+\/[\w.-]+)#(\d+) on staging\b/

function verifyText(e: Entry, run: Run): string {
  const wf = run.workflowName ?? run.name ?? 'deploy'
  const ticket = ticketOf(e.title)
  return (
    `ci-watch: verify ${label(e)} on staging. The deploy run "${wf}" of ${(e.sha ?? '').slice(0, 7)} passed${run.url ? `: ${run.url}` : ''}.` +
    ` Run the \`deploy\` skill steps for this PR on staging (staging only: a release tag stays a decision record), test its test plan,` +
    ` and attach the evidence (screenshots, logs, URLs) to ${ticket ? `the ticket ${ticket}` : 'the ticket of this PR'}.` +
    ` Say in your answer if the verify passed or failed.${nextNote(`staging verify of ${label(e)}`)}`
  )
}

function deployFixText(e: Entry, run: Run, n: number): string {
  const wf = run.workflowName ?? run.name ?? 'deploy'
  const log = run.databaseId ? ` Fetch the failed log with \`gh run view ${run.databaseId} --log-failed -R ${e.repo}\`.` : ''
  return (
    `ci-watch: the deploy of ${label(e)} failed: run "${wf}"${run.url ? ` ${run.url}` : ''}. This is deploy fix try ${n} of ${MAX_DEPLOY_TRIES}.${log}` +
    ` Fix it on a new branch from the latest origin/${e.baseRefName ?? 'main'}, open a follow-up PR, and call mcp__ci-watch__watch` +
    ` with that PR, auto_merge true and follows "${label(e)}".${nextNote(`deploy fix: try ${n} of ${MAX_DEPLOY_TRIES}`)}`
  )
}

/**
 * The close-and-clean turn. `verified`: the verify turn ended. `no-deploy`: no deploy run, so no verify.
 * `unverified`: the verify turn did not end in VERIFY_MS. ci-watch writes the decision record of `unverified`
 * itself; the record of a failed verify only the model can tell, so the turn names its command.
 */
async function closeText($: $T, e: Entry, how: 'verified' | 'no-deploy' | 'unverified', now: number): Promise<string> {
  const ticket = ticketOf(e.title)
  const theTicket = ticket ? `the ticket ${ticket}` : 'the ticket of this PR'
  let head: string
  if (how === 'verified') {
    const rec = record(e, 'verify-failed', `the staging verify of ${label(e)} failed. How to go on?`, ['a person checks it', 'revert the PR'], now)
    head =
      `ci-watch: close and clean up after ${label(e)}. The verify turn ended.` +
      ` 1. If the staging verify passed, close ${theTicket} (the ticket-closer mod asks first) and clear \`next\` on its row.` +
      ` If the verify failed, do not close it.${ifNeeded(rec, e, (await decisionsScript($)) !== undefined, 'waits for a decision: staging verify failed')}`
  } else if (how === 'unverified') {
    const rec = record(
      e,
      'verify-timeout',
      `the staging verify of ${label(e)} did not end in ${VERIFY_MS / 60_000} minutes, so it is not verified. How to go on?`,
      ['a person verifies it', 'close the ticket as done'],
      now,
    )
    head =
      `ci-watch: close and clean up after ${label(e)}. Not verified: the staging verify did not end in ${VERIFY_MS / 60_000} minutes.` +
      ` 1. Do not close ${theTicket} as done.${await decide($, rec, e, 'waits for a decision: not verified on staging')}`
  } else {
    head =
      `ci-watch: close and clean up after ${label(e)}. No deploy workflow ran for ${(e.sha ?? '').slice(0, 7)} in ${DEPLOY_GRACE_MS / 60_000} minutes, so there is no staging verify.` +
      ` 1. Close ${theTicket} as done (the ticket-closer mod asks first) and clear \`next\` on its row.`
  }
  return (
    head +
    ` 2. Run the \`cleanup\` skill rules for this lane: remove its worktree and branch only when they are clean and pushed; keep them otherwise and say why.` +
    ' A production release, a message to other people and a destructive action stay manual: only a decision record.'
  )
}

// ---------- auto-merge inputs ----------

/** The user's GitHub login, from `gh api user` once per module load. Undefined when gh fails. */
async function whoAmI($: $T): Promise<string | undefined> {
  if (myLogin) return myLogin
  const r = await gh($, ['api', 'user', '--jq', '.login'])
  const login = r.exitCode === 0 ? r.stdout.trim() : ''
  if (/^[A-Za-z0-9-]{1,39}$/.test(login)) myLogin = login
  else lastError = `gh api user failed: ${r.stderr.trim().slice(0, 200)}`
  return myLogin
}

/** The merge methods the repo allows, from `gh repo view`. Undefined when gh fails (a hold). */
async function repoMethods($: $T, repo: string): Promise<Method[] | undefined> {
  const r = await gh($, ['repo', 'view', repo, '--json', 'squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed'])
  if (r.exitCode !== 0) return undefined
  try {
    const v = JSON.parse(r.stdout) as { squashMergeAllowed?: unknown; mergeCommitAllowed?: unknown; rebaseMergeAllowed?: unknown }
    const out: Method[] = []
    if (v.squashMergeAllowed === true) out.push('squash')
    if (v.mergeCommitAllowed === true) out.push('merge')
    if (v.rebaseMergeAllowed === true) out.push('rebase')
    return out
  } catch {
    return undefined
  }
}

/** True when ci-watch weighs an auto-merge for this PR at green. */
const isSkipped = (repo: string) => {
  const r = repo.toLowerCase()
  return autoMergeSkip.some(s => (s.endsWith('/*') ? r.startsWith(s.slice(0, -1)) : r === s))
}
const isCandidate = (e: Entry) =>
  !e.mergeRefused && (e.autoMerge === true || (autoMergeOn && e.autoMerge !== false && !isSkipped(e.repo)))

/** The green step: merge turn, hold turn, or only a toast. False when a turn was held (kill switch, cap). */
async function greenStep($: $T, e: Entry, pr: PrView, now: number): Promise<boolean> {
  const name = label(e)
  if (!isCandidate(e)) {
    $.ui.toast(`${name} is green`)
    void $.ui.notify(`${name} is green`, { title: 'ci-watch' }).catch(() => undefined)
    return true
  }
  const killSwitch = await isOff($)
  const me = await whoAmI($)
  const d = autoMergeDecision({ repo: e.repo, pr, killSwitch, me, methods: await repoMethods($, e.repo) })
  if (d.merge) {
    const method = d.method
    const text = async () => mergeText(e, method, now, loopOn, (await decisionsScript($)) !== undefined)
    if (!(await startTurn($, text, e))) return false
    await save($, { ...e, merging: true, hold: undefined })
    await emit($, 'merge-turn-started', e, { method })
    const note = `${name} is green: ci-watch merges it (--${method})`
    $.ui.toast(note)
    void $.ui.notify(note, { title: 'ci-watch' }).catch(() => undefined)
    return true
  }
  const why = d.reasons.join('; ')
  // The kill switch and an unknown login pass: the event waits for the next poll, and nothing is said.
  if (killSwitch || !me) {
    await save($, { ...e, hold: d.reasons[0] })
    return false
  }
  // The same hold of the same head commit is reported one time: a check that runs again does not report it again.
  const heldFor = `${pr.headRefOid ?? ''}:${why}`
  if (e.heldFor === heldFor) {
    await save($, { ...e, hold: why })
    return true
  }
  const reasons = d.reasons
  const cur = { ...e, hold: why, heldFor }
  const report = async () => {
    await save($, cur)
    await emit($, 'hold', e, { reasons })
    const text = `${name} is green; ci-watch does not merge it: ${why}`
    $.ui.toast(text.slice(0, 200))
    void $.ui.notify(text, { title: 'ci-watch' }).catch(() => undefined)
  }
  if (isRuleBlockOnly(d)) {
    const rec = heldRecord(e, reasons, now)
    const body = async () =>
      ruleText(e, loopOn ? ifNeeded(rec, e, (await decisionsScript($)) !== undefined, 'waits for a decision: merge held (a branch rule)', 'If you do not merge it,') : undefined)
    if (!(await startTurn($, body, e))) {
      await save($, { ...e, hold: why })
      return false
    }
    await report()
    await emit($, 'rule-turn-started', e, {})
    return true
  }
  if (e.autoMerge === true) {
    const body = async () =>
      holdText(e, reasons, loopOn ? await decide($, heldRecord(e, reasons, now), e, `waits for a decision: merge held (${reasons[0] ?? ''})`) : undefined)
    if (!(await startTurn($, body, e))) {
      await save($, { ...e, hold: why })
      return false
    }
  }
  await report()
  return true
}

// ---------- polling ----------

/** A fix turn of the loop: counts the try, or after MAX_TRIES starts the last turn. False when the gate held it. */
async function fixTurn($: $T, e: Entry, base: string, why: string, names?: string): Promise<boolean> {
  // An entry from before 0.10.0 can have stopped at a lower limit: it goes on.
  if (e.gaveUp && (e.tries ?? 0) >= MAX_TRIES) {
    $.ui.toast(`${label(e)} is ${why}; ci-watch stopped fixing it after ${MAX_TRIES} tries`)
    return true
  }
  const n = (e.tries ?? 0) + 1
  const now = await $.clock.now()
  const same = names !== undefined && names !== '' && names === e.failedNames ? (e.same ?? 0) + 1 : 0
  const isOver = n > MAX_TRIES
  const text = isOver ? () => stopText($, e, why, now) : fixText(e, base, n, same)
  if (!(await startTurn($, text, e))) return false
  await save($, { ...e, tries: Math.min(n, MAX_TRIES), gaveUp: isOver, failedNames: names, same })
  if (isOver) await emit($, 'hold', e, { reasons: [`${why} after ${MAX_TRIES} fix tries`], stop: true })
  else await emit($, 'fix-try-started', e, { try: n, of: MAX_TRIES, why, checks: names ?? null })
  return true
}

/**
 * Known flaky checks: when every red check of the PR matches the option flakyChecks and they were not run again on
 * this head commit yet, run their workflow runs again (`gh run rerun <id> --failed`). No turn, no fix try.
 * 'rerun': done. 'held': the kill switch is on (the event waits). 'no': not flaky, or the rerun failed.
 */
async function flakyStep($: $T, e: Entry, failed: Failed[], sha: string | undefined): Promise<'rerun' | 'held' | 'no'> {
  if (!sha || flaky.length === 0 || failed.length === 0 || e.flakyRerunSha === sha) return 'no'
  if (!failed.every(f => f.runId && isFlaky(flaky, e.repo, f.name))) return 'no'
  if (await isOff($)) return 'held'
  for (const id of [...new Set(failed.map(f => f.runId as string))]) {
    const r = await gh($, ['run', 'rerun', id, '--failed', '-R', e.repo])
    if (r.exitCode !== 0) {
      lastError = `${label(e)}: gh run rerun ${id} failed: ${r.stderr.trim().slice(0, 200)}`
      return 'no'
    }
  }
  await save($, { ...e, flakyRerunSha: sha })
  const names = failed.map(f => f.name).join(', ')
  await emit($, 'flaky-rerun', e, { sha, checks: failed.map(f => f.name), runs: [...new Set(failed.map(f => f.runId))] })
  $.ui.toast(`${label(e)}: known flaky checks red (${names}); ci-watch runs them again`.slice(0, 200))
  return 'rerun'
}

/** Polls the deploy run of a merged PR. Returns false on a rate-limit error. */
async function pollDeploy($: $T, e: Entry): Promise<boolean> {
  const r = await gh($, ['run', 'list', '--commit', e.sha ?? '', '-R', e.repo, '--json', RUN_FIELDS, '--limit', '20'])
  if (r.exitCode !== 0) {
    if (isRateLimited(r.stderr)) return false
    lastError = `${label(e)} deploy: ${r.stderr.trim().slice(0, 200)}`
    return true
  }
  const { state, run } = deployOf(JSON.parse(r.stdout) as Run[])
  const now = await $.clock.now()
  const k = keyOf(e.sessionId, e)
  await save($, { ...e, checkedAt: now })
  if (state === 'pending') return true
  if (state === 'none') {
    if (now - (e.mergedAt ?? now) < DEPLOY_GRACE_MS) return true
    if (await startTurn($, () => closeText($, e, 'no-deploy', now), e)) {
      await $.store.delete(k)
      await emit($, 'closed', e, { how: 'no-deploy' })
    }
    return true
  }
  if (!run) return true
  if (state === 'success') {
    // The phase goes first: turn.start reads it to record the verify turn, and that turn can start (and end)
    // before $.prompt.submit answers. A turn that did not start puts the phase back.
    await save($, { ...e, checkedAt: now, phase: 'verify', verifyAskedAt: now, verifyTurn: undefined })
    if (await startTurn($, verifyText(e, run), e)) {
      await emit($, 'verify-asked', e, { run: run.databaseId ?? null, sha: e.sha ?? null })
    } else {
      const cur = (await $.store.get(k)) as Entry | undefined
      if (cur?.phase === 'verify' && cur.verifyTurn === undefined) await save($, { ...cur, phase: 'deploy', verifyAskedAt: undefined })
    }
    return true
  }
  const n = (e.deployTries ?? 0) + 1
  if (n <= MAX_DEPLOY_TRIES) {
    if (await startTurn($, deployFixText(e, run, n), e)) {
      await save($, { ...e, checkedAt: now, phase: 'handed', deployTries: n })
      await emit($, 'fix-try-started', e, { try: n, of: MAX_DEPLOY_TRIES, why: 'deploy failed', run: run.databaseId ?? null })
    }
    return true
  }
  const rec = record(e, 'deploy-failed', `the deploy of ${label(e)} still fails after ${MAX_DEPLOY_TRIES} fix tries. How to go on?`, ['a person fixes it', 'revert the PR'], now)
  const text = async () =>
    `ci-watch: the deploy of ${label(e)} failed again after ${MAX_DEPLOY_TRIES} automatic fix tries${run.url ? ` (${run.url})` : ''}. Stop fixing it.` +
    (await decide($, rec, e, `waits for a decision: deploy failed after ${MAX_DEPLOY_TRIES} fix tries`))
  if (await startTurn($, text, e)) {
    await $.store.delete(k)
    await emit($, 'hold', e, { reasons: [`deploy failed after ${MAX_DEPLOY_TRIES} fix tries`], stop: true })
  }
  return true
}

/** Polls one PR. Returns false on a rate-limit error. */
async function pollOne($: $T, e: Entry): Promise<boolean> {
  if (e.phase === 'deploy') return pollDeploy($, e)
  if (e.phase === 'close') {
    const now = await $.clock.now()
    if (await startTurn($, () => closeText($, e, 'verified', now), e)) {
      await $.store.delete(keyOf(e.sessionId, e))
      await emit($, 'closed', e, { how: 'verified' })
    }
    return true
  }
  if (e.phase === 'verify') {
    // The verify turn has VERIFY_MS to end, with or without a recorded turn id. Then the close turn starts, not verified.
    const now = await $.clock.now()
    const asked = e.verifyAskedAt ?? e.checkedAt ?? e.addedAt
    if (now - asked < VERIFY_MS) return true
    if (await startTurn($, () => closeText($, e, 'unverified', now), e)) {
      await $.store.delete(keyOf(e.sessionId, e))
      await emit($, 'verify-timed-out', e, { askedAt: new Date(asked).toISOString(), turn: e.verifyTurn ?? null })
      await emit($, 'closed', e, { how: 'unverified' })
    }
    return true
  }
  if (e.phase === 'handed') return true
  const r = await gh($, ['pr', 'view', String(e.number), '-R', e.repo, '--json', PR_FIELDS])
  if (r.exitCode !== 0) {
    if (isRateLimited(r.stderr)) return false
    lastError = `${label(e)}: ${r.stderr.trim().slice(0, 200)}`
    return true
  }
  const pr = JSON.parse(r.stdout) as PrView
  const { verdict, failed } = verdictOf(pr)
  // For an auto-merge candidate a green PR acts again when what the merge rules read changes.
  // A red check counts by its URL: a run again of the same run id has new job URLs, so its new red is a change.
  const signature =
    verdict === 'red'
      ? `red:${failed.map(f => `${f.name}@${f.url ?? f.runId ?? ''}`).sort().join(',')}`
      : verdict === 'green' && isCandidate(e)
        ? `green:${pr.mergeStateStatus ?? ''}:${pr.reviewDecision ?? ''}:${pr.isDraft === true ? 'draft' : ''}`
        : verdict
  const isChanged = signature !== e.signature
  const now = await $.clock.now()
  const next: Entry = {
    ...e,
    verdict,
    signature,
    title: pr.title ?? e.title,
    url: pr.url ?? e.url,
    baseRefName: pr.baseRefName ?? e.baseRefName,
    checkedAt: now,
    ...(verdict === 'green' ? {} : { hold: undefined, merging: undefined }),
  }
  const name = label(e)

  // The deploy watch, the verify turn and the close turn are only for a PR that ci-watch saw open. A PR that is
  // merged or closed at its first sight (gh said no state at the add, or a standby became the owner after the
  // loop of the old owner) only leaves the list.
  if ((verdict === 'merged' || verdict === 'closed') && e.verdict === undefined && !e.sawOpen) {
    await $.store.delete(keyOf(e.sessionId, e))
    await emit($, 'watch-dropped', next, { state: verdict })
    $.ui.toast(`${name} is already ${verdict}; ci-watch does not watch it`)
    return true
  }
  if (verdict === 'merged' && loopOn && pr.mergeCommit?.oid) {
    await save($, { ...next, phase: 'deploy', sha: pr.mergeCommit.oid, mergedAt: now })
    await emit($, 'merged', next, { sha: pr.mergeCommit.oid })
    $.ui.toast(`${name} is merged; ci-watch watches its deploy`)
    return true
  }
  if (verdict === 'merged' || verdict === 'closed') {
    await $.store.delete(keyOf(e.sessionId, e))
    if (verdict === 'merged') await emit($, 'merged', next, { sha: pr.mergeCommit?.oid ?? null })
    $.ui.toast(`${name} is ${verdict}; ci-watch stopped watching it`)
    return true
  }
  await save($, next)
  if (!isChanged) return true

  // A turn the gate held (kill switch, daily cap) keeps the old signature, so the next poll acts on the event.
  const held = () => save($, { ...next, signature: e.signature })
  const flakyDone = verdict === 'red' ? await flakyStep($, next, failed, pr.headRefOid) : 'no'
  if (flakyDone === 'held') await held()
  else if (flakyDone === 'rerun') {
    // Done: no turn and no fix try. The next red of these checks on this commit goes the normal way.
  } else if ((verdict === 'red' || verdict === 'conflict') && !fixTurns) {
    const text = verdict === 'red' ? `${name} is red: ${failed.map(f => f.name).join(', ')}` : `${name} has merge conflicts`
    $.ui.toast(text)
    void $.ui.notify(text, { title: 'ci-watch' }).catch(() => undefined)
  } else if (verdict === 'red' || verdict === 'conflict') {
    const base = pr.baseRefName ?? 'main'
    const text =
      verdict === 'red'
        ? failedText(e, failed)
        : `ci-watch: ${name} has merge conflicts with ${base}. Fetch origin, rebase onto (or merge) origin/${base}, resolve the conflicts, run the tests, and push.`
    let isStarted: boolean
    if (loopOn) isStarted = await fixTurn($, next, text, verdict === 'red' ? 'red' : 'in conflict', verdict === 'red' ? failed.map(f => f.name).sort().join(', ') : undefined)
    else {
      isStarted = await startTurn($, text, next)
      if (isStarted) await emit($, 'fix-try-started', next, { try: null, why: verdict })
    }
    if (!isStarted) await held()
  } else if (verdict === 'green') {
    if (!(await greenStep($, next, pr, now))) {
      const cur = (await entryOf($, next)) ?? next
      await save($, { ...cur, signature: e.signature })
    }
  }
  return true
}

async function tick($: $T) {
  if (isTicking) return
  isTicking = true
  try {
    try {
      await adopt($)
    } catch (err) {
      lastError = `adopt: ${String(err)}`
    }
    let isLimited = false
    const now = await $.clock.now()
    const mine = await renew($, await entries($), now)
    const all = mine.length > 0 ? await allWatches($) : []
    for (const own of mine) {
      // One PR has one owner: a standby polls nothing and starts no turn.
      const e = await withRole($, own, all, now)
      if (e.standby) continue
      if (!(await pollOne($, e))) {
        isLimited = true
        break
      }
    }
    if (isLimited) await backOff($)
    else if (intervalMs !== BASE_MS) {
      intervalMs = BASE_MS
      schedule($)
    }
    await showStatus($)
  } finally {
    isTicking = false
  }
}

// ---------- command ----------

async function runCommand($: $T, args: string): Promise<string> {
  const [sub = 'list', ...rest] = args.trim().split(/\s+/).filter(Boolean)
  const cwd = await $.session.cwd()
  if (sub === 'list') {
    const list = await entries($)
    const head = `ci-watch: ${list.length} PR(s) watched, every ${Math.round(intervalMs / 1000)} s; allow-poll ${allowPoll ? 'on' : 'off'}.`
    const day = await today($)
    const loopLine = loopOn
      ? `loop on: ${day.count} of ${DAY_CAP} automatic turns today${(await isOff($)) ? '; kill switch on (~/.claude/autonomy.off): no turns' : ''}.`
      : 'loop off.'
    const mergeLine = autoMergeOn
      ? `auto-merge on: ci-watch merges your own green, clean PRs (option autoMerge).${autoMergeSkip.length ? ` Not in: ${autoMergeSkip.join(', ')} (option autoMergeSkip).` : ''}`
      : 'auto-merge off: only PRs with auto-merge on (option autoMerge).'
    const rows = list.map(e => {
      const stage = e.standby ? 'standby: another session has its turns' : e.phase === 'deploy' ? 'merged, deploy watched' : e.phase === 'verify' ? 'merged, verify turn' : e.phase === 'close' ? 'verified, close turn next' : e.phase === 'handed' ? 'merged, fix in a follow-up PR' : (e.verdict ?? 'not checked yet')
      const notes = [
        ...(e.tries ? [`fix try ${e.tries} of ${MAX_TRIES}`] : []),
        ...(e.deployTries ? [`deploy fix try ${e.deployTries} of ${MAX_DEPLOY_TRIES}`] : []),
        ...(e.gaveUp ? ['stopped: needs-you'] : []),
        ...(e.mergeRefused ? ['merge refused'] : []),
        ...(e.autoMerge ? ['auto-merge on'] : []),
        ...(e.autoMerge === false ? ['auto-merge off'] : []),
        ...(e.merging ? ['merging'] : []),
        ...(e.hold && !e.merging ? [`merge held: ${e.hold}`] : []),
        ...(e.flakyRerunSha ? [`flaky checks run again on ${e.flakyRerunSha.slice(0, 7)}`] : []),
        ...(e.adoptedFrom ? ['adopted from an ended session'] : []),
      ]
      return `- ${label(e)} ${stage}${notes.length ? ` (${notes.join(', ')})` : ''}${e.title ? ` — ${e.title}` : ''}`
    })
    const old = await $.store.get(DECISIONS_KEY)
    const decisions = Array.isArray(old) ? (old as DecisionRecord[]).filter(d => d.id === `ci-watch-cap-${day.day}`) : []
    const flakyLine = flaky.length ? [`known flaky checks (option flakyChecks): ${flaky.map(r => `${r.repo}: ${r.patterns.join(', ')}`).join('; ')}.`] : []
    return [
      head,
      loopLine,
      mergeLine,
      ...flakyLine,
      ...rows,
      ...(day.record === 'script' ? [`decision: ci-watch-cap-${day.day} (in ~/${DECISIONS_SCRIPT} list)`] : []),
      ...decisions.map(d => `decision: ${JSON.stringify(d)}`),
      ...(lastError ? [`last error: ${lastError}`] : []),
    ].join('\n')
  }
  if (sub === 'reset-cap') {
    const day = await today($)
    await $.store.set(DAY_KEY, { day: day.day, count: 0 })
    return `ci-watch: the count of automatic turns for ${day.day} is 0 again (cap ${DAY_CAP}).`
  }
  if (sub === 'add' || sub === 'remove' || sub === 'auto-merge') {
    const spec = rest[0]
    if (!spec) return `Usage: /ci-watch ${sub} <pr-url | owner/repo#N | N>${sub === 'auto-merge' ? ' on|off' : ''}`
    const ref = await resolveRef($, spec, cwd)
    if (typeof ref === 'string') return ref
    const k = keyOf(await sessionOf($), ref)
    const old = (await $.store.get(k)) as Entry | undefined
    // A new watch is only for an open PR. When gh does not say the state, the first poll decides.
    const state = old || sub === 'remove' ? undefined : await stateOf($, ref)
    if (state !== undefined && state !== 'OPEN') return notOpenText(ref, state)
    if (sub === 'add') {
      const { entry, isNew } = await addWatch($, ref, state === 'OPEN')
      return `ci-watch: ${isNew ? 'now' : 'already'} watching ${label(ref)}${entry.standby ? ` ${does(entry)}` : ''}.`
    }
    if (sub === 'remove') {
      if (!old) return `ci-watch: ${label(ref)} is not watched.`
      await $.store.delete(k)
      await showStatus($)
      return `ci-watch: stopped watching ${label(ref)}.`
    }
    const on = rest[1]
    if (on !== 'on' && on !== 'off') return 'Usage: /ci-watch auto-merge <pr> on|off'
    const entry = old ?? (await addWatch($, ref, state === 'OPEN')).entry
    // A green PR with auto-merge newly on gets its prompt at the next tick.
    await save($, { ...entry, autoMerge: on === 'on', signature: on === 'on' && entry.verdict === 'green' ? undefined : entry.signature })
    return `ci-watch: auto-merge ${on} for ${label(ref)}.`
  }
  if (sub === 'allow-poll') {
    const on = rest[0]
    if (on !== 'on' && on !== 'off') return 'Usage: /ci-watch allow-poll on|off'
    allowPoll = on === 'on'
    await $.store.set(`allowPoll/${await sessionOf($)}`, allowPoll)
    return `ci-watch: allow-poll ${on}. ${allowPoll ? 'CI wait loops run as asked.' : 'CI wait loops are refused while ci-watch can watch the PR.'}`
  }
  if (sub === 'check') {
    // A command.run hook may not submit a prompt (it would wait on itself),
    // so the poll runs on a timer just after the command answers.
    $.clock.after(1, () => {
      void tick($).catch(err => {
        lastError = String(err)
      })
    })
    return 'ci-watch: checking every watched PR now; the status line shows the result.'
  }
  return 'Usage: /ci-watch list | add <pr> | remove <pr> | auto-merge <pr> on|off | allow-poll on|off | check | reset-cap'
}

// ---------- register ----------

export const register: Register = (on, options) => {
  fixTurns = options.fix_turns !== 'off'
  loopOn = options.loop !== 'off'
  autoMergeOn = options.autoMerge !== false && options.autoMerge !== 'false'
  autoMergeSkip = String(options.autoMergeSkip ?? '').toLowerCase().split(/[\s,]+/).filter(Boolean)
  flaky = parseFlaky(String(options.flakyChecks ?? ''))

  on('session.start', async ($, e, next) => {
    try {
      sessionId = await $.session.id()
      await $.command.register({
        name: 'ci-watch',
        description: 'Watch PR CI: list | add <pr> | remove <pr> | auto-merge <pr> on|off | allow-poll on|off | check | reset-cap',
        argumentHint: 'list | add <pr> | remove <pr> | auto-merge <pr> on|off | allow-poll on|off | check | reset-cap',
      })
      await $.tool.register({
        name: 'watch',
        description:
          'Add a GitHub pull request to the ci-watch list. ci-watch polls its CI and ' +
          (fixTurns
            ? 'starts a new turn when it turns red, has conflicts, or (with auto-merge) is green'
            : 'starts a new turn when it is green with auto-merge on; for red CI and conflicts it only sends a notification, and another watcher does the fix') +
          (loopOn ? '; after a merge it watches the deploy run and starts the verify, close and cleanup turns' : '') +
          '. Call this instead of sleeping or polling CI. `pr` is a PR URL, owner/repo#N, or a number in the repo at `cwd` (default: the session directory).' +
          ' Only an open PR is added. One PR gives its turns to one session: when another session watches the PR already, this session is a standby and gets a turn only after that session ended.',
        inputSchema: {
          type: 'object',
          properties: {
            pr: { type: 'string', description: 'PR URL, owner/repo#N, or N' },
            cwd: { type: 'string', description: 'Repo directory used to resolve a bare number' },
            auto_merge: {
              type: 'boolean',
              description:
                'true: at green, ci-watch merges it when every auto-merge rule holds (your PR, not a draft, all checks passed, CLEAN, no requested changes, no production release, the repo allows a merge method), else a turn says why. false: never auto-merge this PR',
            },
            follows: {
              type: 'string',
              description: 'The merged PR (owner/repo#N) whose failed deploy this PR fixes: this PR takes over its fix-try count',
            },
          },
          required: ['pr'],
        },
      })
      await prune($)
      await ensureStarted($)
      try {
        await adopt($)
      } catch (err) {
        lastError = `adopt: ${String(err)}`
      }
      await showStatus($)
    } catch (err) {
      lastError = String(err)
    }
    return next(e)
  })

  // The watch tool needs no prompt: it only adds a PR to the list.
  on('tool.check', { tool: TOOL }, () => ({ decision: 'allow' as const }))

  // No matcher here: the tool name is compared as a string, so the hook types
  // the same whether or not the MCP type list names this tool yet.
  on('tool.call', async ($, e, next) => {
    if (String(e.tool) !== TOOL) return next(e)
    const args = e as unknown as Record<string, unknown>
    try {
      await ensureStarted($)
      const pr = typeof args.pr === 'string' ? args.pr : String(args.pr ?? '')
      const cwd = typeof args.cwd === 'string' ? args.cwd : await $.session.cwd()
      const ref = await resolveRef($, pr, cwd)
      if (typeof ref === 'string') return { result: ref }
      // A new watch is only for an open PR. When gh does not say the state, the first poll decides.
      const state = (await entryOf($, ref)) ? undefined : await stateOf($, ref)
      if (state !== undefined && state !== 'OPEN') return { result: notOpenText(ref, state) }
      let { entry, isNew } = await addWatch($, ref, state === 'OPEN')
      let note = ''
      const follows = typeof args.follows === 'string' ? parsePrSpec(args.follows) : undefined
      if (isRef(follows)) {
        const old = await entryOf($, follows)
        if (old?.phase === 'handed') {
          entry = { ...entry, deployTries: Math.max(entry.deployTries ?? 0, old.deployTries ?? 0) }
          await save($, entry)
          await $.store.delete(keyOf(old.sessionId, old))
          note += ` It takes over the deploy fix tries of ${label(old)}: ${entry.deployTries} of ${MAX_DEPLOY_TRIES} used.`
        }
      }
      if (args.auto_merge === true && entry.autoMerge !== true) {
        await save($, { ...entry, autoMerge: true, signature: entry.verdict === 'green' ? undefined : entry.signature })
        note += entry.standby
          ? ' Auto-merge is on for the time when this session has the watch.'
          : ' Auto-merge is on: at green ci-watch merges it when the auto-merge rules hold, else a turn says why.'
      } else if (args.auto_merge === false && entry.autoMerge !== false) {
        await save($, { ...entry, autoMerge: false })
        note += ' Auto-merge is off for this PR.'
      }
      return {
        result: `ci-watch ${isNew ? 'now watches' : 'already watches'} ${label(ref)} ${does(entry)}.${note} Do not poll CI.`,
      }
    } catch (err) {
      return { result: `ci-watch: could not add the PR: ${String(err)}` }
    }
  }).catch(($, e, next) => next(e))

  // The verify turn: its start names the PR, its end starts the close-and-clean turn. The text can come with
  // context that another mod put before it, so the match is not tied to the start of the text.
  on('turn.start', async ($, e, next) => {
    try {
      const m = loopOn && e.agentId === undefined ? VERIFY_RE.exec(String(e.text ?? '')) : null
      if (m?.[1] && m[2]) {
        const old = await entryOf($, { repo: m[1], number: Number(m[2]) })
        if (old?.phase === 'verify' && old.verifyTurn === undefined) await save($, { ...old, verifyTurn: e.turnId })
      }
    } catch (err) {
      lastError = String(err)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    try {
      if (loopOn && e.agentId === undefined) {
        const done = (await entries($)).find(x => x.phase === 'verify' && x.verifyTurn === e.turnId)
        if (done && e.reason === 'answer') {
          // A hook may not wait on a new turn: the close turn starts at a poll just after this turn ends.
          await save($, { ...done, phase: 'close' })
          $.clock.after(1, () => {
            void tick($).catch(err => {
              lastError = String(err)
            })
          })
        } else if (done) {
          await $.store.delete(keyOf(done.sessionId, done))
          $.ui.toast(`${label(done)}: the verify turn did not end with an answer; ci-watch stopped the loop`)
          await showStatus($)
        }
      }
    } catch (err) {
      lastError = String(err)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'ci-watch' }, async ($, e) => {
    try {
      await ensureStarted($)
      return { text: await runCommand($, e.args) }
    } catch (err) {
      return { text: `ci-watch failed: ${String(err)}` }
    }
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const cmd = e.command
    let dir: string | undefined
    try {
      await ensureStarted($)
      dir = await expand($, dirOf(cmd))
      if (!allowPoll && isPollCommand(cmd)) {
        const named = prInCommand(cmd)
        let ref: PrRef | undefined
        if (named && 'repo' in named) ref = named
        else if (named) {
          const r = await resolveRef($, String(named.number), dir)
          ref = typeof r === 'string' ? undefined : r
        } else ref = await prOfBranch($, dir)
        // Only an open PR gets a watch, and only then the command is refused: with a PR that is merged or closed,
        // or when gh does not say the state, the command runs and the answer names no PR.
        if (ref && (await stateOf($, ref)) === 'OPEN') {
          const { entry } = await addWatch($, ref, true)
          return {
            deny: `ci-watch watches ${label(ref)} ${does(entry)}. Do not poll; continue with other work or end the turn.`,
          }
        }
      }
    } catch (err) {
      lastError = String(err)
    }

    const ran = await next(e)
    try {
      // A refusal: the call was denied (a deny rule, a hook), or gh failed on a repo rule. Other gh errors are not.
      const isRuleError = ran.isError === true && /policy|protected|not allowed|is required|refus|denied/i.test(ran.text ?? '')
      const refused = loopOn && /\bgh\s+pr\s+merge\b/.test(cmd) && (ran.deny !== undefined || isRuleError)
      const named = refused ? prInCommand(cmd) : undefined
      const ref = isRef(named) ? named : refused ? await prOfBranch($, dir) : undefined
      const old = ref ? await entryOf($, ref) : undefined
      if (old) {
        await save($, { ...old, mergeRefused: true })
        const rec = record(old, 'merge-refused', `a repo rule or a permission rule refused the merge of ${label(old)}. How to go on?`, ['a person merges it', 'leave it open'], await $.clock.now())
        await emit($, 'hold', old, { reasons: [`merge refused${ran.deny ? `: ${ran.deny.slice(0, 200)}` : ''}`], refused: true })
        const note =
          `ci-watch: the merge of ${label(old)} was refused${ran.deny ? ` (${ran.deny})` : ''}. The refusal is final: do not retry and do not work around it.` +
          (await decide($, rec, old, 'waits for a decision: merge refused'))
        // A denied call carries no context: the note goes with the reason.
        if (ran.deny !== undefined) return { deny: `${ran.deny}\n${note}` }
        return { ...ran, context: [...(ran.context ?? []), note] }
      }
    } catch (err) {
      lastError = String(err)
    }
    try {
      const isPush = /\bgit\b[^\n;&|]*\bpush\b/.test(cmd) || /\bgh\s+pr\s+create\b/.test(cmd)
      if (isPush && ran.deny === undefined && ran.isError !== true) {
        const fromOutput = ran.text ? URL_RE.exec(ran.text) : null
        const ref =
          /\bgh\s+pr\s+create\b/.test(cmd) && fromOutput?.[1] && fromOutput[2]
            ? { repo: fromOutput[1], number: Number(fromOutput[2]) }
            : await prOfBranch($, dir)
        if (ref) {
          // The PR is open: `gh pr create` just made it, or gh said so for the PR of the branch.
          const { entry, isNew } = await addWatch($, ref, true)
          const note = `ci-watch ${isNew ? 'now watches' : 'still watches'} ${label(ref)} ${does(entry)}. Do not poll CI.`
          return { ...ran, context: [...(ran.context ?? []), note] }
        }
      }
    } catch (err) {
      lastError = String(err)
    }
    return ran
  }).catch(($, e, next) => next(e))
}
