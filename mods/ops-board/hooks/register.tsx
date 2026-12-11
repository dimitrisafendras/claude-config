import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { OpsAgent, OpsBoard, OpsCi, OpsLane, OpsPr, OpsTask, OpsVerdict } from '../types'
import { claimsOutcome, decisionArgs, decisionOf, isCoordinator, isRecentLedger, laneHealth, laneLabel, lastActivity, ledgerName, nextStep, sessionOf, stepText, upsertLane } from './lanes'
import type { ClaimsOutcome, LanePatch, LaneMark, LaneSession, Ledger, LedgerLane } from './lanes'

const PANE = 'ops-board'
const TITLE = 'Ops board'
const PR_EVERY_MS = 2 * 60 * 1000
const AGENTS_EVERY_MS = 20 * 1000
const RECENT_MS = 7 * 24 * 60 * 60 * 1000
const RECHECK_MS = 30 * 60 * 1000
const MAX_VIEWS = 10
const KEEP_ENDED_MS = 30 * 60 * 1000
const BACKOFF_MIN_MS = 4 * 60 * 1000
const BACKOFF_MAX_MS = 30 * 60 * 1000
const LANES_EVERY_MS = 2 * 60 * 1000
const DEFAULT_SILENT_MIN = 20
const SESSIONS_SERVER = 'ccd_session_mgmt'
const LANE_TOOL = 'mcp__ops-board__lane'

const RATE_LIMIT = /rate limit|secondary rate|abuse detection|submitted too quickly/i
const ENDED = new Set(['completed', 'failed', 'killed'])
const FAILED = new Set(['failed', 'killed'])
const BAD_CONCLUSIONS = new Set(['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'ERROR'])
const VERDICT_ORDER: OpsVerdict[] = ['red', 'conflict', 'changes-requested', 'pending', 'green', 'unknown', 'old']

const EMPTY: OpsBoard = {
  agents: [],
  spawned: {},
  tasks: [],
  tasksAt: 0,
  prs: [],
  prsAt: 0,
  prError: '',
  ghCalls: 0,
  backoffUntil: 0,
  backoffMs: 0,
  isRefreshing: false,
  ci: {},
  lanes: [],
  lanesAt: 0,
  laneError: '',
  isKillSwitchOn: false,
}

const board = atom({ plugin: 'ops-board', key: 'board' } as const, EMPTY, { shape: 'board-2' })

type $T = EngineInterface

// ---------- bash ----------
// bashOf has one copy in each of ci-watch, flow-view, memory-governor, ops-board and verify-gate, because a mod
// cannot import from another mod. The copies are the same: change all of them together.
let bashBin: string | undefined

/** The bash for the scripts. On Windows the first bash on PATH can be WSL, so Git Bash comes first. */
async function bashOf($: EngineInterface, home: string): Promise<string> {
  if (bashBin) return bashBin
  const set = await $.env.get('CLAUDE_CODE_GIT_BASH_PATH')
  if (set) return (bashBin = set)
  if (/^[A-Za-z]:\//.test(home.replace(/\\/g, '/'))) {
    const git = 'C:/Program Files/Git/bin/bash.exe'
    if (await $.fs.exists(git).catch(() => false)) return (bashBin = git)
  }
  return (bashBin = 'bash')
}

/** One file command through bash: `script` is the bash text, `args` are $1, $2 ... (never part of the text). */
async function sh($: $T, script: string, ...args: string[]) {
  return $.process.run([await bashOf($, (await homeOf($)) ?? ''), '-c', script, 'sh', ...args], { timeoutMs: 5000 })
}

/** The line goes to ~/.claude/status-lines/ops-board.txt for the status-pane mod, not under the prompt. */
async function lineOut($: $T, text: string | undefined): Promise<void> {
  {
    try {
      const home = await homeOf($)
      if (!home) return
      const dir = `${home}/.claude/status-lines`
      // Through bash: a Windows desktop app has no mkdir of its own. The folder is usually there already.
      await sh($, 'mkdir -p "$1"', dir).catch(() => undefined)
      await $.fs.write(`${dir}/ops-board.txt`, text ?? '')
    } catch {
      // A missing line is cosmetic.
    }
  }
}

// Module caches: lost on reload, rebuilt on the next refresh.
let isPrRunning = false
let lastStatus = ''
let isLaneRunning = false
// Set from the `silent_minutes` option when the module loads.
let silentMs = DEFAULT_SILENT_MIN * 60 * 1000
// The ids of this session: the engine's and the desktop app's (from get_session "self"), read once.
let ownIds: string[] | undefined
// The last row seen for each lane and when it changed: a change is activity.
const seen = new Map<string, { sig: string; changedAt?: number }>()

function agentState(status: string): 'running' | 'done' | 'failed' {
  if (FAILED.has(status)) return 'failed'
  if (status === 'completed') return 'done'
  return 'running'
}

function age(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.round(m / 60)
  if (h < 48) return `${h}h`
  return `${Math.round(h / 24)}d`
}

function clip(text: string, width: number): string {
  if (width <= 1) return text.slice(0, 1)
  return text.length > width ? text.slice(0, width - 1) + '…' : text
}

type Check = { __typename?: string; status?: string; conclusion?: string; state?: string; name?: string; context?: string }
type View = { statusCheckRollup?: Check[]; mergeable?: string; reviewDecision?: string }

export function verdictOf(view: View): { verdict: OpsVerdict; detail?: string } {
  if (view.mergeable === 'CONFLICTING') return { verdict: 'conflict', detail: 'merge conflict' }
  if (view.reviewDecision === 'CHANGES_REQUESTED') return { verdict: 'changes-requested', detail: 'changes requested' }
  const checks = view.statusCheckRollup ?? []
  const failed: string[] = []
  let pending = 0
  for (const c of checks) {
    const name = c.name ?? c.context ?? '?'
    if (c.__typename === 'StatusContext' || (c.state !== undefined && c.status === undefined)) {
      const st = (c.state ?? '').toUpperCase()
      if (st === 'FAILURE' || st === 'ERROR') failed.push(name)
      else if (st !== 'SUCCESS') pending += 1
      continue
    }
    if ((c.status ?? '').toUpperCase() !== 'COMPLETED') {
      pending += 1
      continue
    }
    if (BAD_CONCLUSIONS.has((c.conclusion ?? '').toUpperCase())) failed.push(name)
  }
  if (failed.length > 0) return { verdict: 'red', detail: `failed: ${failed.slice(0, 3).join(', ')}` }
  if (pending > 0) return { verdict: 'pending', detail: `${pending} pending` }
  return { verdict: 'green', detail: checks.length === 0 ? 'no checks' : `${checks.length} checks` }
}

async function refreshAgents($: $T): Promise<void> {
  try {
    const list = await $.agent.list()
    const now = await $.clock.now()
    await update($, board, b => {
      const prev = new Map(b.agents.map(a => [a.id, a]))
      const ids = new Set(list.map(a => a.id))
      const agents: OpsAgent[] = list.map(a => {
        const p = prev.get(a.id)
        const sp = b.spawned[a.id]
        const one: OpsAgent = {
          id: a.id,
          label: a.name ?? (a.description !== '' ? a.description : a.type),
          type: a.type,
          model: sp?.model ?? p?.model ?? '?',
          status: a.status,
          firstSeen: sp?.startedAt ?? p?.firstSeen ?? now,
        }
        if (ENDED.has(a.status)) one.endedAt = p?.endedAt ?? now
        return one
      })
      // An ended agent the engine dropped stays listed for a while.
      for (const p of b.agents) {
        if (!ids.has(p.id) && p.endedAt !== undefined && now - p.endedAt < KEEP_ENDED_MS) agents.push(p)
      }
      return { ...b, agents }
    })
  } catch {
    // The list is read again on the next tick.
  }
}

async function ghJson($: $T, argv: string[]): Promise<{ ok: true; value: unknown } | { ok: false; error: string; isRateLimit: boolean }> {
  try {
    const r = await $.process.run(['gh', ...argv], { timeoutMs: 30000 })
    if (r.exitCode !== 0) {
      const error = (r.stderr || r.stdout).trim().split('\n')[0] ?? 'gh failed'
      return { ok: false, error, isRateLimit: RATE_LIMIT.test(r.stderr + r.stdout) }
    }
    return { ok: true, value: JSON.parse(r.stdout) }
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err)
    return { ok: false, error, isRateLimit: RATE_LIMIT.test(error) }
  }
}

type SearchRow = { number: number; title: string; url: string; updatedAt: string; repository: { nameWithOwner: string } }

async function backOff($: $T, error: string): Promise<void> {
  const now = await $.clock.now()
  await update($, board, b => {
    const backoffMs = Math.min(BACKOFF_MAX_MS, Math.max(BACKOFF_MIN_MS, b.backoffMs * 2))
    return { ...b, backoffMs, backoffUntil: now + backoffMs, prError: `gh rate limit: ${error}` }
  })
}

async function refreshPrs($: $T, force: boolean): Promise<void> {
  if (isPrRunning) return
  isPrRunning = true
  try {
    const now = await $.clock.now()
    const start = await read($, board)
    if (!force && now < start.backoffUntil) return
    await update($, board, b => ({ ...b, isRefreshing: true }))
    const search = await ghJson($, [
      'search', 'prs', '--author', '@me', '--state', 'open',
      '--json', 'number,title,repository,url,updatedAt', '--limit', '50',
    ])
    if (!search.ok) {
      if (search.isRateLimit) await backOff($, search.error)
      else await update($, board, b => ({ ...b, prError: search.error }))
      return
    }
    const rows = (Array.isArray(search.value) ? (search.value as SearchRow[]) : [])
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    const ci: Record<string, OpsCi> = { ...start.ci }
    const prs: OpsPr[] = []
    let calls = 0
    let isLimited = false
    let limitError = ''
    for (const row of rows) {
      const repo = row.repository.nameWithOwner
      const key = `${repo}#${row.number}`
      const base = { repo, number: row.number, title: row.title, url: row.url, updatedAt: row.updatedAt }
      const cached = ci[key]
      const isRecent = now - Date.parse(row.updatedAt) < RECENT_MS
      const isFresh =
        cached !== undefined &&
        cached.updatedAt === row.updatedAt &&
        cached.verdict !== 'pending' &&
        now - cached.checkedAt < RECHECK_MS
      if (!isRecent) {
        prs.push({ ...base, verdict: 'old', detail: 'not checked: no update in 7 days' })
        continue
      }
      if (isFresh) {
        prs.push({ ...base, verdict: cached.verdict, ...(cached.detail ? { detail: cached.detail } : {}) })
        continue
      }
      if (isLimited || calls >= MAX_VIEWS) {
        prs.push({ ...base, verdict: cached?.verdict ?? 'unknown', detail: 'check waits for next refresh' })
        continue
      }
      calls += 1
      const view = await ghJson($, [
        'pr', 'view', String(row.number), '-R', repo, '--json', 'statusCheckRollup,mergeable,reviewDecision',
      ])
      if (!view.ok) {
        if (view.isRateLimit) {
          isLimited = true
          limitError = view.error
        }
        prs.push({ ...base, verdict: cached?.verdict ?? 'unknown', detail: view.error })
        continue
      }
      const v = verdictOf(view.value as View)
      ci[key] = { updatedAt: row.updatedAt, verdict: v.verdict, checkedAt: now, ...(v.detail ? { detail: v.detail } : {}) }
      prs.push({ ...base, ...v })
    }
    // Forget cache rows of PRs that are no longer open.
    const open = new Set(prs.map(p => `${p.repo}#${p.number}`))
    for (const key of Object.keys(ci)) if (!open.has(key)) delete ci[key]
    await update($, board, b => ({
      ...b,
      prs,
      ci,
      prsAt: now,
      ghCalls: calls + 1,
      prError: '',
      backoffMs: isLimited ? b.backoffMs : 0,
      backoffUntil: isLimited ? b.backoffUntil : 0,
    }))
    if (isLimited) await backOff($, limitError)
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err)
    await update($, board, b => ({ ...b, prError: error })).catch(() => undefined)
  } finally {
    isPrRunning = false
    await update($, board, b => ({ ...b, isRefreshing: false })).catch(() => undefined)
    await pushStatus($)
  }
}

// ---------- lanes ----------

async function homeOf($: $T): Promise<string | undefined> {
  const home = (await $.env.get('HOME')) || (await $.env.get('USERPROFILE'))
  return home ? home.replace(/\\/g, '/').replace(/\/+$/, '') : undefined
}

const textOf = (r: { content: readonly { type: string; text?: string }[] }) =>
  r.content.map(c => (c.type === 'text' && typeof c.text === 'string' ? c.text : '')).join('')

/** The session tools of the desktop app, when this session has them; undefined otherwise. */
async function sessionInfo($: $T, id: string): Promise<LaneSession | undefined> {
  try {
    const r = await $.mcp.call(SESSIONS_SERVER, 'get_session', { session_id: id })
    return sessionOf(textOf(r), r.isError)
  } catch {
    return undefined
  }
}

async function idsOfThisSession($: $T): Promise<string[]> {
  if (ownIds !== undefined) return ownIds
  const ids: string[] = []
  try {
    ids.push(await $.session.id())
  } catch {
    // No id from the engine.
  }
  try {
    const r = await $.mcp.call(SESSIONS_SERVER, 'get_session', { session_id: 'self' })
    const j = JSON.parse(textOf(r)) as { sessionId?: unknown }
    if (!r.isError && typeof j.sessionId === 'string') ids.push(j.sessionId)
  } catch {
    // No desktop app tools: the engine's id only.
  }
  ownIds = ids
  return ids
}

/** Adds one decision record with decisions.sh, the one writer of the decision file. Throws when the script fails. */
async function writeDecision($: $T, home: string, l: LedgerLane, file: string, health: OpsLane['health'], now: number): Promise<string> {
  const rec = decisionOf(l, file, health, now)
  const r = await $.process.run([await bashOf($, home), `${home}/.claude/decisions.sh`, ...decisionArgs(rec, 'ops-board')], { timeoutMs: 20000 })
  if (r.exitCode !== 0) throw new Error(`decisions.sh failed (exit ${r.exitCode}): ${(r.stderr || r.stdout).trim().slice(0, 120)}. Run install.sh in the main checkout.`)
  return rec.id
}

/** One event to the event file, with events.sh. Never throws: the event is a count for the report, not a gate. */
async function addEvent($: $T, home: string, event: string, f: { repo?: string; ticket?: string; session?: string; detail?: Record<string, unknown> }): Promise<void> {
  try {
    const argv = [await bashOf($, home), `${home}/.claude/events.sh`, 'add', 'ops-board', event]
    if (f.repo) argv.push('--repo', f.repo)
    if (f.ticket) argv.push('--ticket', f.ticket)
    if (f.session) argv.push('--session', f.session)
    if (f.detail) argv.push('--detail', JSON.stringify(f.detail))
    await $.process.run(argv, { timeoutMs: 10000 })
  } catch {
    // No event; the lane work goes on.
  }
}

const ticketOf = (l: LedgerLane): string | undefined => (l.items ?? []).find((x): x is string => typeof x === 'string' && /^[A-Z][A-Z0-9]*-\d+$/.test(x))

// ---------- the lane tool ----------

const TICKET_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/

/** Takes the lock folder of the ledger file; a lock older than 30 s is left by a dead writer and is removed. */
async function lockLedger($: $T, path: string): Promise<boolean> {
  for (let i = 0; i < 30; i++) {
    const r = await sh($, 'mkdir "$1"', path)
    if (r.exitCode === 0) return true
    const st = await $.fs.stat(path).catch(() => undefined)
    if (st !== undefined && (await $.clock.now()) - st.mtimeMs > 30_000) {
      await sh($, 'rmdir "$1"', path)
      continue
    }
    await $.clock.sleep(100)
  }
  return false
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined)

/**
 * `lane` tool: claim, update or release one ticket for one lane. It runs claims.sh (one owner for each ticket) and writes
 * the lane's row in the paralel ledger ~/.claude/paralel/<repo>-<YYYY-MM-DD>.json, in one call, under a lock, so two lanes
 * never lose each other's rows. A claim that another owner holds is refused and writes no row. Any other failure of
 * claims.sh (no script, no bash, a timeout, an unknown exit code) is not a refusal: the row is written, and the answer
 * says that claims.sh did not run and that the ticket is not claimed.
 */
async function laneTool($: $T, a: Record<string, unknown>): Promise<string> {
  const action = str(a.action)
  if (action !== 'claim' && action !== 'update' && action !== 'release') return 'lane: action must be claim, update or release.'
  const ticket = str(a.ticket)
  if (ticket === undefined || !TICKET_RE.test(ticket)) return 'lane: ticket is needed (letters, digits, . _ : -).'
  const repo = str(a.repo)
  if (repo === undefined) return 'lane: repo is needed (owner/name).'
  const home = await homeOf($)
  if (!home) return 'lane: HOME and USERPROFILE are not set.'
  let session = str(a.session)
  if (session === undefined) {
    try {
      session = await $.session.id()
    } catch {
      session = undefined
    }
  }
  if (session === undefined) return 'lane: session is needed (the id of this session).'
  const board = str(a.board) ?? (repo.split('/').pop() ?? repo)
  const key = `${board}:${ticket}`
  const claims = `${home}/.claude/claims.sh`
  const ttl = typeof a.ttl_hours === 'number' && a.ttl_hours > 0 ? String(Math.floor(a.ttl_hours)) : undefined
  const note = str(a.note)
  const run = async (sub: string, withNote: boolean): Promise<ClaimsOutcome> => {
    const argv = [await bashOf($, home), claims, sub, key, '--owner', session as string]
    if (sub !== 'release' && ttl !== undefined) argv.push('--ttl', ttl)
    if (withNote && note !== undefined) argv.push('--note', note)
    try {
      return claimsOutcome(key, await $.process.run(argv, { timeoutMs: 20000 }))
    } catch (err) {
      return claimsOutcome(key, { error: err instanceof Error ? err.message : String(err) })
    }
  }

  // 1. The claim. Only "another owner holds it" is a refusal: nothing is written. Any other failure (claims.sh failed,
  // or bash or the script did not run) is reported, and the row is written.
  let r: ClaimsOutcome
  if (action === 'claim') {
    r = await run('claim', true)
    if (r.kind === 'held') return `lane: refused. ${r.text}. Take another ticket.`
  } else if (action === 'update') {
    r = await run('heartbeat', false)
    // No claim, or an expired one: take it, or learn who holds it. A run that did not start is not tried again.
    if (r.kind === 'held' || r.kind === 'failed') r = await run('claim', true)
    if (r.kind === 'held') return `lane: refused. ${r.text}. This lane does not hold ${key}.`
  } else {
    r = await run('release', false)
    if (r.kind === 'held') return `lane: refused. ${r.text}. This lane does not hold ${key}.`
  }
  const claimText = r.kind === 'ok' ? r.text : ''
  const notDone = action === 'claim' ? 'the ticket is not claimed' : action === 'update' ? 'the claim is not renewed' : 'the claim is not released'
  const claimFail = r.kind === 'ok' ? undefined : `claims.sh ${r.kind === 'failed' ? 'failed' : 'did not run'}: ${r.text}`
  const claimWarn = claimFail === undefined ? '' : ` ${claimFail}; ${notDone}.`

  // 2. The ledger row, in one write.
  const now = await $.clock.now()
  const nowIso = new Date(now).toISOString()
  const dir = `${home}/.claude/paralel`
  const file = ledgerName(repo, now)
  const path = `${dir}/${file}`
  const pr = a.pr === null ? null : typeof a.pr === 'number' ? a.pr : typeof a.pr === 'string' && /^\d+$/.test(a.pr) ? Number(a.pr) : undefined
  const patch: LanePatch = { ticket, session }
  const set = (k: 'lane' | 'name' | 'branch' | 'worktree', v: string | undefined) => {
    if (v !== undefined) patch[k] = v
  }
  set('lane', str(a.lane))
  set('name', str(a.name))
  set('branch', str(a.branch))
  set('worktree', str(a.worktree))
  if (pr !== undefined) patch.pr = pr
  if (note !== undefined) patch.note = note
  patch.state = str(a.state) ?? (action === 'claim' ? 'running' : action === 'release' ? 'done' : undefined)
  if (patch.state === undefined) delete patch.state
  const made = await sh($, 'mkdir -p "$1"', dir)
  if (made.exitCode !== 0) return `lane: cannot make ${dir}: ${made.stderr.trim().slice(0, 120)}.${claimWarn}`
  const lockPath = `${path}.lock`
  if (!(await lockLedger($, lockPath))) return `lane: the lock ${lockPath} stays busy; the ledger row is not written.${claimWarn}`
  let row: LedgerLane | undefined
  try {
    let old: Ledger | undefined
    if (await $.fs.exists(path)) {
      try {
        old = JSON.parse(String(await $.fs.read(path))) as Ledger
      } catch {
        return `lane: ${path} does not parse; it is left as it is.${claimWarn}`
      }
    }
    const next = upsertLane(old, repo, patch, nowIso)
    row = next.lanes?.find(l => (l.items ?? []).includes(ticket))
    const tmp = `${path}.tmp.${now}.${Math.floor(Math.random() * 1e6)}`
    await $.fs.write(tmp, JSON.stringify(next, null, 2) + '\n')
    const mv = await sh($, 'mv -f "$1" "$2"', tmp, path)
    if (mv.exitCode !== 0) return `lane: mv failed: ${mv.stderr.trim().slice(0, 120)}.${claimWarn}`
  } finally {
    await sh($, 'rmdir "$1"', lockPath).catch(() => undefined)
  }
  void addEvent($, home, `lane-${action}`, { repo, ticket, session, detail: { lane: row?.lane, state: row?.state, pr: row?.pr ?? null, branch: row?.branch } })
  const where = `lane ${row?.lane ?? '?'} of ${file}`
  const rowText = `state ${row?.state ?? '-'}${row?.pr ? `, PR ${row.pr}` : ''}`
  if (claimFail !== undefined) return `lane: ${claimFail}. The ledger row is written (${where}, ${ticket}, ${rowText}); ${notDone}.`
  const verb = action === 'claim' ? 'claimed' : action === 'update' ? 'updated' : 'released'
  return `${where}: ${verb} ${ticket}, ${rowText}.${claimText ? ` ${claimText}.` : ''}`
}

async function refreshLanes($: $T): Promise<void> {
  if (isLaneRunning) return
  isLaneRunning = true
  try {
    const home = await homeOf($)
    if (!home) throw new Error('HOME and USERPROFILE are not set')
    const now = await $.clock.now()
    const isOff = await $.fs.exists(`${home}/.claude/autonomy.off`).catch(() => true)
    const dir = `${home}/.claude/paralel`
    const names = (await $.fs.exists(dir)) ? (await $.fs.list(dir)).filter(f => f.kind === 'file' && isRecentLedger(f.name, now)).map(f => f.name).sort() : []
    const ids = await idsOfThisSession($)
    const lanes: OpsLane[] = []
    let startedTurn = false
    let error = ''
    for (const file of names) {
      let ledger: Ledger
      try {
        ledger = JSON.parse(await $.fs.read(`${dir}/${file}`)) as Ledger
      } catch {
        error = `${file} does not parse`
        continue
      }
      const isMine = isCoordinator(ledger.coordinator, ids)
      for (const l of Array.isArray(ledger.lanes) ? ledger.lanes : []) {
        const key = `${file}#${l.lane ?? '?'}`
        const sig = JSON.stringify(l)
        const was = seen.get(key)
        const changedAt = was === undefined ? undefined : was.sig !== sig ? now : was.changedAt
        seen.set(key, { sig, ...(changedAt !== undefined ? { changedAt } : {}) })
        const state = typeof l.state === 'string' ? l.state : ''
        const first = laneHealth(l, lastActivity(l, ledger, undefined, changedAt), now, silentMs)
        // Ask the session tools only for a lane that is not done: it may be active, archived or gone.
        const session = first.health === 'done' || typeof l.session !== 'string' ? undefined : await sessionInfo($, l.session)
        const { health, why } = session === undefined ? first : laneHealth(l, lastActivity(l, ledger, session, changedAt), now, silentMs, session)
        const row: OpsLane = { key, file, lane: l.lane ?? '?', label: laneLabel(l), state, health, why, isMine }
        const markKey = `lane/${key}`
        const mark = ((await $.store.get(markKey)) as LaneMark | undefined) ?? {}
        if (mark.decidedAt !== undefined) row.done = 'decision written'
        else if (mark.restartAt !== undefined) row.done = 'restart asked'
        else if (mark.checkAt !== undefined) row.done = 'check asked'
        const step = nextStep(health, mark, l.restarts, now, silentMs)
        // Turns start only in the coordinator, one step for each refresh, and never with the kill switch on.
        if (step !== undefined && isMine && !isOff && !startedTurn) {
          if (step === 'decide') {
            try {
              const id = await writeDecision($, home, l, file, health, now)
              await $.store.set(markKey, { ...mark, decidedAt: now })
              void addEvent($, home, 'lane-decision', { repo: ledger.repo, ticket: ticketOf(l), detail: { lane: l.lane, health, id } })
              row.done = 'decision written'
              $.ui.toast(`ops-board: ${row.label} is still ${health} after one check and one restart. Decision record ${id} is in ~/.claude/autonomy/decisions.json.`)
            } catch (err) {
              error = err instanceof Error ? err.message : String(err)
            }
          } else {
            await $.store.set(markKey, step === 'check' ? { ...mark, checkAt: now } : { ...mark, restartAt: now })
            row.done = step === 'check' ? 'check asked' : 'restart asked'
            startedTurn = true
            void addEvent($, home, step === 'check' ? 'lane-check' : 'lane-restart', { repo: ledger.repo, ticket: ticketOf(l), detail: { lane: l.lane, health, why } })
            await $.prompt.submit({ text: stepText(step, l, file, health, why) })
          }
        }
        lanes.push(row)
      }
    }
    await update($, board, b => ({ ...b, lanes, lanesAt: now, laneError: error, isKillSwitchOn: isOff }))
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err)
    await update($, board, b => ({ ...b, laneError: error })).catch(() => undefined)
  } finally {
    isLaneRunning = false
    await pushStatus($)
  }
}

const sickLanes = (b: OpsBoard) => b.lanes.filter(l => l.health === 'silent' || l.health === 'dead')

function counts(b: OpsBoard) {
  const byVerdict = new Map<OpsVerdict, number>()
  for (const pr of b.prs) byVerdict.set(pr.verdict, (byVerdict.get(pr.verdict) ?? 0) + 1)
  const running = b.agents.filter(a => agentState(a.status) === 'running').length
  const failed = b.agents.filter(a => agentState(a.status) === 'failed').length
  return { byVerdict, running, failed }
}

export function statusLine(b: OpsBoard): string {
  const { byVerdict, running, failed } = counts(b)
  const sick = sickLanes(b).length
  const agents = `agents ${running}${failed > 0 ? ` (${failed} failed)` : ''}${sick > 0 ? ` · lanes ${sick} need a check` : ''}`
  if (b.prsAt === 0) return `${agents} · PR …`
  const parts = VERDICT_ORDER.filter(v => v !== 'old' && (byVerdict.get(v) ?? 0) > 0).map(
    v => `${byVerdict.get(v)} ${v === 'changes-requested' ? 'changes' : v}`,
  )
  return `${agents} · PR ${parts.length > 0 ? parts.join(' ') : 'none'}`
}

async function pushStatus($: $T): Promise<void> {
  try {
    const line = statusLine(await read($, board))
    if (line !== lastStatus) {
      lastStatus = line
      await lineOut($, line)
    }
  } catch {
    // Kept as it was.
  }
}

function sortedAgents(agents: OpsAgent[]): OpsAgent[] {
  const rank = { running: 0, failed: 1, done: 2 } as const
  return [...agents].sort((a, b) => rank[agentState(a.status)] - rank[agentState(b.status)] || b.firstSeen - a.firstSeen)
}

function needsYou(b: OpsBoard): { prs: OpsPr[]; agents: OpsAgent[] } {
  return {
    prs: b.prs.filter(p => p.verdict === 'conflict' || p.verdict === 'changes-requested'),
    agents: b.agents.filter(a => agentState(a.status) === 'failed'),
  }
}

function agentAge(a: OpsAgent, now: number): string {
  return a.endedAt !== undefined ? `ran ${age(a.endedAt - a.firstSeen)}, ended ${age(now - a.endedAt)} ago` : age(now - a.firstSeen)
}

export function summary(b: OpsBoard, now: number): string {
  const lines: string[] = []
  const { running } = counts(b)
  const agents = sortedAgents(b.agents)
  lines.push(`**Agents**: ${running} running, ${agents.length - running} ended`)
  for (const a of agents.filter(x => agentState(x.status) === 'running')) {
    lines.push(`- ${a.label} (${a.type}, ${a.model}) ${a.status}, ${agentAge(a, now)}`)
  }
  if (b.tasks.length > 0) {
    lines.push(`**Background tasks** (at last turn end, ${age(now - b.tasksAt)} ago): ${b.tasks.length}`)
    for (const t of b.tasks) lines.push(`- ${t.type} ${t.status}: ${clip(t.description, 80)}`)
  }
  if (b.prsAt === 0) {
    lines.push(`**PRs**: not loaded yet${b.prError ? ` (${b.prError})` : ''}`)
  } else {
    lines.push(`**PRs** (${b.prs.length} open, read ${age(now - b.prsAt)} ago${b.prError ? `; ${b.prError}` : ''})`)
    for (const v of VERDICT_ORDER) {
      const group = b.prs.filter(p => p.verdict === v)
      if (group.length === 0) continue
      lines.push(`- ${v}: ${group.map(p => `[${p.repo.split('/')[1]}#${p.number}](${p.url})`).join(', ')}`)
    }
  }
  if (b.lanes.length > 0) {
    lines.push(`**Lanes** (paralel ledgers, read ${age(now - b.lanesAt)} ago${b.isKillSwitchOn ? '; kill switch on: no turns' : ''})`)
    for (const l of b.lanes) lines.push(`- ${l.health} ${l.label}: ${l.why}${l.done ? ` (${l.done})` : ''}`)
  }
  const need = needsYou(b)
  const sick = sickLanes(b)
  if (need.prs.length + need.agents.length + sick.length === 0) {
    lines.push('**Needs you**: nothing')
  } else {
    lines.push('**Needs you**')
    for (const p of need.prs) lines.push(`- ${p.verdict}: [${p.repo}#${p.number}](${p.url}) ${p.title}`)
    for (const a of need.agents) lines.push(`- agent ${a.status}: ${a.label} (${a.type})`)
    for (const l of sick) lines.push(`- lane ${l.health}: ${l.label}`)
  }
  return lines.join('\n')
}

const VERDICT_COLOR: Record<OpsVerdict, 'error' | 'warning' | 'success' | 'inactive' | 'text'> = {
  red: 'error',
  conflict: 'error',
  'changes-requested': 'warning',
  pending: 'warning',
  green: 'success',
  unknown: 'inactive',
  old: 'inactive',
}

export const register: Register = (on, options) => {
  const minutes = Number(options.silent_minutes)
  silentMs = (Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_SILENT_MIN) * 60 * 1000

  on('session.start', async ($, e, next) => {
    // /status and /doctor are Claude Code's own names: $.command.register refuses them.
    await $.command
      .register({ name: 'ops-status', description: 'Ops board summary: agents, background tasks, your PRs, what needs you' })
      .catch(() => undefined)
    await $.command.register({ name: 'ops', description: 'Open the Ops board pane' }).catch(() => undefined)
    try {
      await $.tool.register({
        name: 'lane',
        description:
          'Claim, update or release one ticket for a paralel lane, and write the lane row in the ledger, in one call. It runs claims.sh (one owner for each ticket) and writes ~/.claude/paralel/<repo>-<YYYY-MM-DD>.json (ticket, repo, branch, session id, PR, state, updated time). `claim`: take the ticket and add the row (state running); refused, with the holder named and no row written, when another lane holds the ticket. When claims.sh itself fails or does not run, the answer starts with "lane: claims.sh did not run" (or "failed"): the row is written, but the ticket is not claimed. `update`: renew the claim and change the row (state, PR, branch). `release`: free the claim and set the final state (default done; use blocked or stopped for a lane that did not finish). Call it at the start of a lane, at each state change, and at the end: ops-board reads this ledger to find silent and dead lanes.',
        inputSchema: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['claim', 'update', 'release'], description: 'claim, update or release' },
            ticket: { type: 'string', description: 'The ticket id, for example SN-7' },
            repo: { type: 'string', description: 'owner/name of the repo; the ledger file is named after the name' },
            board: { type: 'string', description: 'The board of the claim key <board>:<ticket>; default: the repo name' },
            session: { type: 'string', description: 'The id of the lane session; default: this session' },
            lane: { type: 'string', description: 'The lane letter for a new row; default: the first free letter' },
            name: { type: 'string', description: 'The lane name, for example lane-a-web' },
            branch: { type: 'string', description: 'The branch of the lane' },
            worktree: { type: 'string', description: 'The worktree folder of the lane' },
            pr: { type: ['number', 'null'], description: 'The PR number, or null for none' },
            state: { type: 'string', description: 'running, review, ready, merged, verified, done, blocked, failed ...' },
            note: { type: 'string', description: 'A short note for the claim and the row' },
            ttl_hours: { type: 'number', description: 'Hours that the claim lasts without an update; default 4' },
          },
          required: ['action', 'ticket', 'repo'],
        },
      })
    } catch {
      // The tool is missing this session; the ledger can still be written by hand.
    }
    try {
      $.clock.every(AGENTS_EVERY_MS, () => {
        void refreshAgents($).then(() => pushStatus($))
      })
      $.clock.every(PR_EVERY_MS, () => {
        void refreshPrs($, false)
      })
      $.clock.every(LANES_EVERY_MS, () => {
        void refreshLanes($)
      })
      $.clock.after(1500, () => {
        void refreshAgents($).then(() => refreshLanes($)).then(() => refreshPrs($, false))
      })
    } catch {
      // The board stays empty; /ops-status says so.
    }
    return next(e)
  })

  on('command.run', { command: 'ops-status' }, async $ => {
    try {
      await refreshAgents($)
      await refreshLanes($)
      if ((await read($, board)).prsAt === 0) await refreshPrs($, false)
      await pushStatus($)
      return { text: summary(await read($, board), await $.clock.now()) }
    } catch (err) {
      return { text: `ops-board: could not read the status (${err instanceof Error ? err.message : String(err)}).` }
    }
  })

  on('command.run', { command: 'ops' }, async $ => {
    try {
      const opened = await $.ui.open({ id: PANE, title: TITLE })
      void refreshAgents($)
      return { text: opened.isPlaced ? 'Ops board opened.' : `Ops board waits to be placed: ${opened.reason}` }
    } catch (err) {
      return { text: `ops-board: could not open the pane (${err instanceof Error ? err.message : String(err)}).` }
    }
  })

  on('agent.spawn', async ($, e, next) => {
    const ran = await next(e)
    try {
      if (ran.deny === undefined && ran.agentId !== undefined) {
        const id = ran.agentId
        const now = await $.clock.now()
        await update($, board, b => ({ ...b, spawned: { ...b.spawned, [id]: { model: ran.model, startedAt: now } } }))
        void refreshAgents($)
      }
    } catch {
      // The agent is still listed, without its model.
    }
    return ran
  }).catch(($, e, next) => next(e))

  // No tool.check hook: the tool changes only the claim folder and the ledger of the lanes. The tool name is compared as a string.
  on('tool.call', async ($, e, next) => {
    if (String(e.tool) !== LANE_TOOL) return next(e)
    try {
      return { result: await laneTool($, e as unknown as Record<string, unknown>) }
    } catch (err) {
      return { result: `lane failed: ${err instanceof Error ? err.message : String(err)}` }
    }
  }).catch(($, e, next) => next(e))

  on('classic.Stop', async ($, e, next) => {
    try {
      const tasks: OpsTask[] = (e.background_tasks ?? []).map(t => ({
        id: t.id,
        type: t.type,
        status: t.status,
        description: t.command ?? t.description,
      }))
      const now = await $.clock.now()
      await update($, board, b => ({ ...b, tasks, tasksAt: now }))
    } catch {
      // The last snapshot stands.
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Link } = $.ui.resolve(e)
    const b = await read($, board)
    const now = await $.clock.now()
    const width = Math.max(20, e.props.bodyColumns)
    const agents = sortedAgents(b.agents)
    const need = needsYou(b)
    const copy = (url: string, surface: typeof e.surface) => {
      void $.ui.copy({ text: url, surface }).then(r => $.ui.toast(r.isCopied ? `Copied ${url}` : `Not copied: ${r.reason}`))
    }
    const prHead =
      b.prsAt === 0
        ? 'not loaded'
        : `${b.prs.length} open · read ${age(now - b.prsAt)} ago · ${b.ghCalls} gh calls`
    const backoff = now < b.backoffUntil ? ` · backoff ${age(b.backoffUntil - now)}` : ''

    return (
      <Box flexDirection="column">
        <Box flexDirection="row">
          <Text dimColor>{clip(`${statusLine(b)}${b.isRefreshing ? ' · refreshing' : ''} `, width - 12)}</Text>
          <Button
            key="refresh"
            label="Refresh"
            onPress={() => {
              void refreshAgents($).then(() => refreshPrs($, true))
            }}
          />
        </Box>

        <Text bold>Needs you</Text>
        {need.prs.length + need.agents.length + sickLanes(b).length === 0 && <Text dimColor>nothing</Text>}
        {sickLanes(b).map(l => (
          <Text key={`needlane:${l.key}`} color={l.health === 'dead' ? 'error' : 'warning'}>
            {clip(`lane ${l.health}: ${l.label}`, width)}
          </Text>
        ))}
        {need.prs.map(p => (
          <Button key={`need:${p.repo}#${p.number}`} plain onPress={press => copy(p.url, press.surface)}>
            <Text color={VERDICT_COLOR[p.verdict]}>{p.verdict}</Text> {clip(`${p.repo.split('/')[1]}#${p.number} ${p.title}`, width - p.verdict.length - 2)}
          </Button>
        ))}
        {need.agents.map(a => (
          <Text color="error">
            {clip(`agent ${a.status}: ${a.label} (${a.type})`, width)}
          </Text>
        ))}

        <Text bold>Lanes</Text>
        {b.lanes.length === 0 && <Text dimColor>{b.lanesAt === 0 ? 'not read yet' : 'none in the paralel ledgers of today and yesterday'}</Text>}
        {b.isKillSwitchOn && b.lanes.length > 0 && <Text color="warning">kill switch on (~/.claude/autonomy.off): no turns</Text>}
        {b.laneError !== '' && <Text color="warning">{clip(b.laneError, width)}</Text>}
        {b.lanes.map(l => (
          <Text
            key={`lane:${l.key}`}
            dimColor={l.health === 'done'}
            color={l.health === 'dead' ? 'error' : l.health === 'silent' ? 'warning' : undefined}
          >
            {clip(`${l.health.padEnd(7)} ${l.label} · ${l.why}${l.done ? ` · ${l.done}` : ''}${l.isMine ? '' : ' · not this coordinator'}`, width)}
          </Text>
        ))}

        <Text bold>Agents</Text>
        {agents.length === 0 && <Text dimColor>none</Text>}
        {agents.map(a => (
          <Text dimColor={agentState(a.status) === 'done'} color={agentState(a.status) === 'failed' ? 'error' : undefined}>
            {clip(`${agentState(a.status).padEnd(7)} ${a.label} · ${a.type} · ${a.model} · ${agentAge(a, now)}`, width)}
          </Text>
        ))}

        <Text bold>Background tasks</Text>
        {b.tasksAt === 0 && <Text dimColor>none seen yet (read at each turn end)</Text>}
        {b.tasksAt !== 0 && b.tasks.length === 0 && <Text dimColor>none at last turn end ({age(now - b.tasksAt)} ago)</Text>}
        {b.tasks.map(t => (
          <Text >{clip(`${t.status.padEnd(8)} ${t.type} · ${t.description}`, width)}</Text>
        ))}

        <Text bold>My PRs</Text>
        <Text dimColor>{clip(`${prHead}${backoff}`, width)}</Text>
        {b.prError !== '' && <Text color="warning">{clip(b.prError, width)}</Text>}
        {b.prs.map(p => (
          <Box key={`prrow:${p.repo}#${p.number}`} flexDirection="row">
            <Button key={`pr:${p.repo}#${p.number}`} plain onPress={press => copy(p.url, press.surface)}>
              <Text color={VERDICT_COLOR[p.verdict]}>{p.verdict.padEnd(8)}</Text> {clip(`${p.repo.split('/')[1]}#${p.number} ${p.title}`, width - 16)}
            </Button>
            <Text> </Text>
            <Link href={p.url} label="open" />
          </Box>
        ))}
        <Text dimColor>Press a PR row to copy its link.</Text>
      </Box>
    )
  })
}
