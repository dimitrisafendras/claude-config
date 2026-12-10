import { expect, mock, test } from 'claude-code/testing'
import type { On, ProcessRunResult, ToolCallArgs } from 'claude-code'

import { claimsOutcome, decisionArgs, decisionOf, isCoordinator, isRecentLedger, laneHealth, lastActivity, ledgerName, nextStep, sessionOf, upsertLane } from '../hooks/lanes'

const MIN = 60_000
const LIMIT = 20 * MIN
const NOW = Date.parse('2026-11-25T12:00:00')

test('isRecentLedger: today and yesterday only', () => {
  expect(isRecentLedger('web-2026-11-25.json', NOW)).toBe(true)
  expect(isRecentLedger('web-2026-11-24.json', NOW)).toBe(true)
  expect(isRecentLedger('web-2026-11-22.json', NOW)).toBe(false)
  expect(isRecentLedger('notes.json', NOW)).toBe(false)
})

test('laneHealth: silent, dead, done and ok', () => {
  const running = { lane: 'A', state: 'running', lastReport: new Date(NOW - 30 * MIN).toISOString() }
  const act = lastActivity(running, {}, undefined, undefined)
  expect(laneHealth(running, act, NOW, LIMIT).health).toBe('silent')
  expect(laneHealth(running, NOW - 5 * MIN, NOW, LIMIT).health).toBe('ok')
  // The session tools say it works now: not silent.
  expect(laneHealth(running, act, NOW, LIMIT, { isRunning: true }).health).toBe('ok')
  expect(laneHealth({ state: 'failed (memory)' }, undefined, NOW, LIMIT).health).toBe('dead')
  expect(laneHealth({ state: 'running' }, NOW, NOW, LIMIT, { isArchived: true }).health).toBe('dead')
  // A PR or a done mark is not dead.
  expect(laneHealth({ state: 'failed', pr: 12 }, NOW, NOW, LIMIT).health).toBe('ok')
  expect(laneHealth({ state: 'done; worktree removed' }, undefined, NOW, LIMIT).health).toBe('done')
  // A change seen in the row is activity.
  expect(lastActivity(running, {}, undefined, NOW - MIN)).toBe(NOW - MIN)
})

test('nextStep: one check, one restart, one decision record, then nothing', () => {
  expect(nextStep('ok', {}, 0, NOW, LIMIT)).toBeUndefined()
  expect(nextStep('silent', {}, 0, NOW, LIMIT)).toBe('check')
  expect(nextStep('silent', { checkAt: NOW - 5 * MIN }, 0, NOW, LIMIT)).toBeUndefined()
  expect(nextStep('silent', { checkAt: NOW - LIMIT }, 0, NOW, LIMIT)).toBe('restart')
  expect(nextStep('dead', { checkAt: NOW - 2 * LIMIT, restartAt: NOW - LIMIT }, 0, NOW, LIMIT)).toBe('decide')
  // A restart the ledger counts already is the one restart.
  expect(nextStep('dead', { checkAt: NOW - LIMIT }, 1, NOW, LIMIT)).toBe('decide')
  expect(nextStep('dead', { checkAt: 1, restartAt: 2, decidedAt: 3 }, 0, NOW, LIMIT)).toBeUndefined()
})

test('decision records: the routines format, and the arguments of decisions.sh add', () => {
  const rec = decisionOf({ lane: 'B', name: 'lane-b', items: ['SN-12', 'docs'] }, 'web-2026-11-25.json', 'dead', NOW)
  expect(Object.keys(rec)).toEqual(['id', 'ticket', 'question', 'options', 'default', 'deadline', 'reversible'])
  expect(rec.id).toBe('ops-board-lane-web-2026-11-25-B')
  expect(rec.ticket).toBe('SN-12')
  expect(rec.options).toHaveLength(2)
  expect(rec.options).toContain(rec.default)
  expect(rec.deadline).toBe(new Date(NOW + 24 * 3600 * 1000).toISOString())
  const args = decisionArgs(rec, 'ops-board')
  expect(args.slice(0, 4)).toEqual(['add', '--id', 'ops-board-lane-web-2026-11-25-B', '--ticket'])
  expect(args[args.indexOf('--ticket') + 1]).toBe('SN-12')
  expect(args.filter(x => x === '--option')).toHaveLength(2)
  expect(args[args.indexOf('--default') + 1]).toBe(rec.default)
  expect(args[args.indexOf('--deadline') + 1]).toBe(rec.deadline)
  expect(args[args.indexOf('--src') + 1]).toBe('ops-board')
  expect(args).not.toContain('--irreversible')
  // No ticket: no --ticket. Not reversible: --irreversible.
  const none = decisionArgs({ ...rec, ticket: null, reversible: false }, 'x')
  expect(none).not.toContain('--ticket')
  expect(none).toContain('--irreversible')
})

test('ledgerName and upsertLane: the row of a ticket, the first free letter, the rest of the file kept', () => {
  expect(ledgerName('acme/web', NOW)).toBe('web-2026-11-25.json')
  expect(ledgerName('solo', NOW)).toBe('solo-2026-11-25.json')
  const iso = '2026-11-25T12:00:00.000Z'
  // A new file: header and one row.
  const one = upsertLane(undefined, 'acme/web', { ticket: 'SN-9', session: 's1', branch: 'feature/x', pr: null, state: 'running' }, iso)
  expect(one.repo).toBe('acme/web')
  expect(one.started).toBe(iso)
  expect(one.updated).toBe(iso)
  expect(one.lanes).toEqual([{ lane: 'A', items: ['SN-9'], name: 'lane-a', restarts: 0, lastReport: iso, session: 's1', branch: 'feature/x', pr: null, state: 'running' }])
  // A second ticket gets the next letter; the first row stays.
  const two = upsertLane(one, 'acme/web', { ticket: 'SN-10', state: 'running' }, iso)
  expect(two.lanes?.map(l => l.lane)).toEqual(['A', 'B'])
  // The same ticket again changes its row only; fields that the call does not name stay.
  const upd = upsertLane({ ...two, coordinator: 'c1', queue: [1] } as never, 'acme/web', { ticket: 'SN-9', pr: 580, state: 'review' }, '2026-11-25T13:00:00.000Z')
  expect(upd.lanes?.[0]).toMatchObject({ lane: 'A', session: 's1', branch: 'feature/x', pr: 580, state: 'review', lastReport: '2026-11-25T13:00:00.000Z', restarts: 0 })
  expect(upd.lanes?.[1]).toEqual(two.lanes?.[1])
  expect((upd as { coordinator?: string }).coordinator).toBe('c1')
  expect((upd as { queue?: unknown }).queue).toEqual([1])
  expect(upd.started).toBe(iso)
  // A wanted letter that is taken is not used.
  expect(upsertLane(two, 'acme/web', { ticket: 'SN-11', lane: 'A' }, iso).lanes?.[2]?.lane).toBe('C')
  expect(upsertLane(two, 'acme/web', { ticket: 'SN-11', lane: 'F' }, iso).lanes?.[2]?.lane).toBe('F')
})

test('isCoordinator and sessionOf', () => {
  expect(isCoordinator('local_abcdef12-3456', ['abcdef12-3456'])).toBe(true)
  expect(isCoordinator('someone-else-0000', ['abcdef12-3456'])).toBe(false)
  expect(isCoordinator('', ['abcdef12-3456'])).toBe(false)
  expect(sessionOf('{"isRunning":false,"isArchived":true,"lastActivityAt":"2026-11-25T10:00:00Z"}', false)).toEqual({
    isRunning: false,
    isArchived: true,
    lastActivityAt: Date.parse('2026-11-25T10:00:00Z'),
  })
  expect(sessionOf('Session not found', true)).toEqual({ isMissing: true })
  expect(sessionOf('server down', true)).toBeUndefined()
})

// ---------- the loop in a session ----------

const HOME = '/home/me'
const LEDGER = `${HOME}/.claude/paralel/web-2026-11-25.json`
const DECISIONS = `${HOME}/.claude/autonomy/decisions.json`

// On Windows the test engine turns /home/me into E:\home\me. The paths are kept the way a Linux path is written.
const norm = (path: string) => path.replace(/^[A-Za-z]:/, '').replace(/\\/g, '/')

type ClaimAnswer = { code: number; out: string }

// Git Bash of Git for Windows, without its drive letter (see norm).
const GIT_BASH_PATH = '/Program Files/Git/bin/bash.exe'
// On Linux the test engine gives the path below the working folder, not as a drive path: compare the end of the path.
const isGitBash = (path: string) => path.replace(/\\/g, '/').endsWith(GIT_BASH_PATH)

type Opts = { coordinator?: string; off?: boolean; noLedger?: boolean; claims?: (sub: string) => ClaimAnswer; env?: Record<string, string>; gitBash?: boolean }

function world(on: On, opts: Opts = {}) {
  const clock = mock.clock(on, { now: NOW })
  mock.env(on, opts.env ?? { HOME })
  mock.store(on)
  const files = new Map<string, string>()
  if (opts.noLedger !== true) files.set(
    LEDGER,
    JSON.stringify({
      repo: 'acme/web',
      started: new Date(NOW - 60 * MIN).toISOString(),
      coordinator: opts.coordinator ?? 'local_sess-0001-abcd',
      lanes: [
        { lane: 'A', items: ['SN-7'], name: 'lane-a', branch: 'feature/a', state: 'running', lastReport: new Date(NOW - 30 * MIN).toISOString(), restarts: 0 },
        { lane: 'B', items: ['SN-8'], name: 'lane-b', state: 'done', restarts: 0 },
      ],
    }),
  )
  const prompts: string[] = []
  const toasts: string[] = []
  const calls: string[][] = []
  const dirs = new Set<string>()
  const done = (): { value: ProcessRunResult } => ({ value: { exitCode: 0, stdout: '[]', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
  on('session.id', () => ({ value: 'sess-0001-abcd' }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__ops-board__${e.name}` } }))
  on('mcp.call', () => ({ value: { content: [{ type: 'text', text: 'no such server' }], isError: true } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('agent.list', () => ({ value: [] }))
  on('prompt.submit', (_, e) => {
    prompts.push(e.text)
    return { text: e.text }
  })
  const asked: string[] = []
  on('fs.exists', (_, e) => {
    asked.push(isGitBash(e.path) ? GIT_BASH_PATH : norm(e.path))
    if (isGitBash(e.path)) return { value: opts.gitBash === true }
    return { value: norm(e.path) === `${HOME}/.claude/paralel` || files.has(norm(e.path)) || (opts.off === true && norm(e.path) === `${HOME}/.claude/autonomy.off`) }
  })
  on('fs.list', () => ({ value: [{ name: 'web-2026-11-25.json', kind: 'file', size: 1, mtimeMs: NOW, isLink: false }, { name: 'old-2026-11-01.json', kind: 'file', size: 1, mtimeMs: NOW, isLink: false }] }))
  on('fs.read', (_, e) => ({ value: files.get(norm(e.path)) ?? '' }) as never)
  on('fs.write', (_, e) => {
    files.set(norm(e.path), e.text)
    return { value: undefined }
  })
  const out = (exitCode: number, stdout: string): { value: ProcessRunResult } => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
  on('process.run', (_, e) => {
    calls.push([...e.argv])
    const [cmd, flag, script, , x, y] = e.argv
    // File commands come through `bash -c` with the paths as arguments.
    if (cmd === 'bash' && flag === '-c' && x !== undefined) {
      if (script === 'mkdir -p "$1"') return out(0, '')
      if (script === 'mkdir "$1"') {
        if (dirs.has(x)) return out(1, '')
        dirs.add(x)
        return out(0, '')
      }
      if (script === 'rmdir "$1"') return out(dirs.delete(x) ? 0 : 1, '')
      if (script === 'mv -f "$1" "$2"' && y !== undefined) {
        files.set(norm(y), files.get(norm(x)) ?? '')
        files.delete(norm(x))
        return out(0, '')
      }
    }
    if (cmd === 'bash' && flag?.endsWith('/claims.sh') && script !== undefined) {
      const a = opts.claims?.(script) ?? { code: 0, out: `${script} ok` }
      return out(a.code, a.out)
    }
    return done()
  })
  return { clock, files, prompts, toasts, calls, asked }
}

const isDecisionAdd = (a: string[]) => a[0] === 'bash' && (a[1] ?? '').endsWith('/.claude/decisions.sh') && a[2] === 'add'
const isEvent = (a: string[], name: string) => a[0] === 'bash' && (a[1] ?? '').endsWith('/.claude/events.sh') && a[4] === name
const LANE = (extra: Record<string, unknown>) => ({ tool: 'mcp__ops-board__lane', repo: 'acme/web', ...extra }) as unknown as ToolCallArgs

test('a silent lane gets one check turn, one restart turn, then one decision record', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await w.clock.advance(2000)
  expect(w.prompts).toHaveLength(1)
  expect(w.prompts[0]).toContain('lane A (lane-a; SN-7)')
  expect(w.prompts[0]).toContain('Check it once')

  // Still silent: no second check; after the limit, one restart.
  await w.clock.advance(10 * MIN)
  expect(w.prompts).toHaveLength(1)
  await w.clock.advance(12 * MIN)
  expect(w.prompts).toHaveLength(2)
  expect(w.prompts[1]).toContain('Restart it once')
  expect(w.prompts[1]).toContain('feature/a')

  // Still silent after the restart: a decision record, and no more turns.
  await w.clock.advance(22 * MIN)
  // The record is written by decisions.sh, never by the mod itself.
  expect(w.files.has(DECISIONS)).toBe(false)
  const recs = w.calls.filter(isDecisionAdd)
  expect(recs).toHaveLength(1)
  expect(recs[0]?.[4]).toBe('ops-board-lane-web-2026-11-25-A')
  expect(recs[0]?.[recs[0].indexOf('--ticket') + 1]).toBe('SN-7')
  expect(recs[0]?.[recs[0].indexOf('--src') + 1]).toBe('ops-board')
  // Each step has its event: one check, one restart, one decision.
  expect(w.calls.filter(a => isEvent(a, 'lane-check'))).toHaveLength(1)
  expect(w.calls.filter(a => isEvent(a, 'lane-restart'))).toHaveLength(1)
  expect(w.calls.filter(a => isEvent(a, 'lane-decision'))).toHaveLength(1)
  expect(w.toasts.join('\n')).toContain('Decision record ops-board-lane-web-2026-11-25-A')
  await w.clock.advance(60 * MIN)
  expect(w.prompts).toHaveLength(2)
  expect(w.calls.filter(isDecisionAdd)).toHaveLength(1)

  const ui = await $.ui.mount({
    plugin: 'ops-board',
    component: 'Pane',
    requestId: 'ops-board',
    surface: 'desktop',
    props: { title: 'Ops board', isFocused: false, bodyColumns: 160, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  })
  expect(await ui.find({ type: 'Text', text: /silent +lane A .*decision written/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /lane silent: lane A/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /done +lane B/ })).toBeDefined()
  await ui.unmount()
})

test('the kill switch and another coordinator start no turn; the lane still shows', async ($, on) => {
  const w = world(on, { off: true })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await w.clock.advance(60 * MIN)
  expect(w.prompts).toHaveLength(0)
  expect(w.calls.filter(isDecisionAdd)).toHaveLength(0)
  const out = await $.command.run({ command: 'ops-status', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } })
  expect(out.text).toContain('kill switch on: no turns')
  expect(out.text).toContain('- lane silent: lane A')
})

test('a ledger of another coordinator: shown, no turn', async ($, on) => {
  const w = world(on, { coordinator: 'local_other-9999-zzzz' })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await w.clock.advance(60 * MIN)
  expect(w.prompts).toHaveLength(0)
})

test('the silent limit is an option', { options: { silent_minutes: 45 } }, async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await w.clock.advance(2000)
  // 30 minutes without a report is under 45.
  expect(w.prompts).toHaveLength(0)
  await w.clock.advance(16 * MIN)
  expect(w.prompts).toHaveLength(1)
})

// ---------- the lane tool ----------

const ledgerOf = (w: { files: Map<string, string> }) => JSON.parse(w.files.get(LEDGER) ?? '{}') as { repo?: string; coordinator?: string; updated?: string; lanes?: Record<string, unknown>[] }

test('lane claim: claims.sh runs, and the row is in the ledger in one call', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const r = await $.tool.call(LANE({ action: 'claim', ticket: 'SN-9', branch: 'feature/nine', name: 'lane-c-web', note: 'ask ai', ttl_hours: 6 }))
  expect(String(r.result)).toMatch(/^lane C of web-2026-11-25\.json: claimed SN-9, state running\./)
  const claim = w.calls.find(a => (a[1] ?? '').endsWith('/.claude/claims.sh'))
  expect(claim?.slice(2)).toEqual(['claim', 'web:SN-9', '--owner', 'sess-0001-abcd', '--ttl', '6', '--note', 'ask ai'])
  const led = ledgerOf(w)
  expect(led.coordinator).toBe('local_sess-0001-abcd')
  expect(led.lanes).toHaveLength(3)
  expect(led.lanes?.[2]).toMatchObject({ lane: 'C', items: ['SN-9'], session: 'sess-0001-abcd', branch: 'feature/nine', name: 'lane-c-web', state: 'running', restarts: 0, note: 'ask ai' })
  expect(typeof led.lanes?.[2]?.lastReport).toBe('string')
  // The other rows are not touched.
  expect(led.lanes?.[0]).toMatchObject({ lane: 'A', items: ['SN-7'], state: 'running' })
  // One event; the lock folder and the temp file are gone.
  expect(w.calls.filter(a => isEvent(a, 'lane-claim'))).toHaveLength(1)
  expect([...w.files.keys()].filter(k => k.includes('.tmp.'))).toHaveLength(0)
  expect(w.calls.filter(a => a[2] === 'mkdir "$1"')).toHaveLength(1)
  expect(w.calls.filter(a => a[2] === 'rmdir "$1"')).toHaveLength(1)
})

test('lane claim: a ticket that another lane holds is refused and writes no row', async ($, on) => {
  const w = world(on, { claims: sub => (sub === 'claim' ? { code: 1, out: 'web:SN-9: held by sess-other since 2026-11-25 10:00, until 2026-11-25 14:00' } : { code: 0, out: 'ok' }) })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const before = w.files.get(LEDGER)
  const r = await $.tool.call(LANE({ action: 'claim', ticket: 'SN-9' }))
  expect(String(r.result)).toMatch(/^lane: refused\. web:SN-9: held by sess-other/)
  expect(w.files.get(LEDGER)).toBe(before)
  expect(w.calls.filter(a => isEvent(a, 'lane-claim'))).toHaveLength(0)
})

test('lane update: renews the claim and changes only the named fields of the row', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const r = await $.tool.call(LANE({ action: 'update', ticket: 'SN-7', pr: 580, state: 'review' }))
  expect(String(r.result)).toMatch(/^lane A of web-2026-11-25\.json: updated SN-7, state review, PR 580\./)
  expect(w.calls.find(a => (a[1] ?? '').endsWith('/claims.sh'))?.slice(2, 3)).toEqual(['heartbeat'])
  expect(ledgerOf(w).lanes?.[0]).toMatchObject({ lane: 'A', name: 'lane-a', branch: 'feature/a', pr: 580, state: 'review', restarts: 0 })
  // The state is not changed when the call names none.
  await $.tool.call(LANE({ action: 'update', ticket: 'SN-7', pr: '581' }))
  expect(ledgerOf(w).lanes?.[0]).toMatchObject({ pr: 581, state: 'review' })
})

test('lane update: no claim yet (heartbeat refused) takes the claim', async ($, on) => {
  const w = world(on, { claims: sub => ({ code: sub === 'heartbeat' ? 1 : 0, out: sub === 'heartbeat' ? 'web:SN-7: no live claim of sess-0001-abcd' : 'claimed' }) })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const r = await $.tool.call(LANE({ action: 'update', ticket: 'SN-7', state: 'review' }))
  expect(String(r.result)).toMatch(/updated SN-7/)
  expect(w.calls.filter(a => (a[1] ?? '').endsWith('/claims.sh')).map(a => a[2])).toEqual(['heartbeat', 'claim'])
})

test('lane update: a lane that does not hold the claim is refused and writes no row', async ($, on) => {
  const w = world(on, { claims: () => ({ code: 1, out: 'web:SN-7: held by sess-other' }) })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const before = w.files.get(LEDGER)
  const r = await $.tool.call(LANE({ action: 'update', ticket: 'SN-7', state: 'review' }))
  expect(String(r.result)).toMatch(/^lane: refused\. web:SN-7: held by sess-other\. This lane does not hold web:SN-7\./)
  expect(w.files.get(LEDGER)).toBe(before)
})

test('lane release: frees the claim and sets the final state', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const r = await $.tool.call(LANE({ action: 'release', ticket: 'SN-7', pr: 580 }))
  expect(String(r.result)).toMatch(/released SN-7, state done, PR 580/)
  expect(w.calls.find(a => (a[1] ?? '').endsWith('/claims.sh'))?.slice(2)).toEqual(['release', 'web:SN-7', '--owner', 'sess-0001-abcd'])
  expect(ledgerOf(w).lanes?.[0]).toMatchObject({ state: 'done', pr: 580 })
  await $.tool.call(LANE({ action: 'release', ticket: 'SN-7', state: 'blocked' }))
  expect(ledgerOf(w).lanes?.[0]).toMatchObject({ state: 'blocked' })
})

test('lane: no ledger yet makes the file; a claims.sh that does not run is reported and the row is still written', async ($, on) => {
  const w = world(on, { noLedger: true, claims: () => ({ code: 127, out: 'bash: /home/me/.claude/claims.sh: No such file or directory' }) })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const r = await $.tool.call(LANE({ action: 'claim', ticket: 'SN-1', session: 'lane-sess-1', pr: null }))
  expect(String(r.result)).toBe(
    'lane: claims.sh did not run: bash: /home/me/.claude/claims.sh: No such file or directory. The ledger row is written (lane A of web-2026-11-25.json, SN-1, state running); the ticket is not claimed.',
  )
  const led = ledgerOf(w)
  expect(led.repo).toBe('acme/web')
  expect(led.lanes).toHaveLength(1)
  expect(led.lanes?.[0]).toMatchObject({ lane: 'A', items: ['SN-1'], session: 'lane-sess-1', pr: null, state: 'running' })
})

// The fault seen on Windows: the first bash on PATH was WSL, which exits 1 with its own error (in UTF-16).
const WSL = '<\u00003\u0000>\u0000WSL (12) ERROR: CreateProcessCommon:881: execvpe(/bin/bash) failed: No such file or directory\n'

test('lane claim: bash that does not start (WSL, exit 1) is no refusal; the row is written and the ticket is not claimed', async ($, on) => {
  const w = world(on, { claims: () => ({ code: 1, out: WSL }) })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const r = String((await $.tool.call(LANE({ action: 'claim', ticket: 'SN-9' }))).result)
  expect(r).not.toMatch(/refused|Take another ticket/)
  expect(r).toMatch(/^lane: claims\.sh did not run: <3>WSL \(12\) ERROR: CreateProcessCommon:881: execvpe\(\/bin\/bash\) failed: No such file or directory\. /)
  expect(r).toContain('The ledger row is written (lane C of web-2026-11-25.json, SN-9, state running); the ticket is not claimed.')
  expect(ledgerOf(w).lanes?.[2]).toMatchObject({ lane: 'C', items: ['SN-9'], state: 'running' })
  expect(w.calls.filter(a => isEvent(a, 'lane-claim'))).toHaveLength(1)
})

test('lane update: bash that does not start is not tried again as a claim, and is no refusal', async ($, on) => {
  const w = world(on, { claims: () => ({ code: 1, out: WSL }) })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const r = String((await $.tool.call(LANE({ action: 'update', ticket: 'SN-7', state: 'review' }))).result)
  expect(r).toMatch(/^lane: claims\.sh did not run: <3>WSL .*The ledger row is written \(lane A of web-2026-11-25\.json, SN-7, state review\); the claim is not renewed\.$/)
  expect(w.calls.filter(a => (a[1] ?? '').endsWith('/claims.sh')).map(a => a[2])).toEqual(['heartbeat'])
  expect(ledgerOf(w).lanes?.[0]).toMatchObject({ lane: 'A', state: 'review' })
})

test('lane release: a run that throws and claims.sh that is busy are no refusal', async ($, on) => {
  let mode: 'throw' | 'busy' = 'throw'
  const w = world(on, {
    claims: () => {
      if (mode === 'throw') throw new Error('timed out after 20000 ms')
      return { code: 1, out: 'web:SN-7: busy, try again' }
    },
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const thrown = String((await $.tool.call(LANE({ action: 'release', ticket: 'SN-7' }))).result)
  // A hook that throws leaves process.run with no answer, so the run throws, as a run that cannot start does.
  expect(thrown).toMatch(/^lane: claims\.sh did not run: [^\n]+\. The ledger row is written \(lane A of web-2026-11-25\.json, SN-7, state done\); the claim is not released\.$/)
  mode = 'busy'
  const busy = String((await $.tool.call(LANE({ action: 'release', ticket: 'SN-7', state: 'blocked' }))).result)
  expect(busy).toBe('lane: claims.sh failed: exit 1: web:SN-7: busy, try again. The ledger row is written (lane A of web-2026-11-25.json, SN-7, state blocked); the claim is not released.')
  expect(ledgerOf(w).lanes?.[0]).toMatchObject({ state: 'blocked' })
})

test('claimsOutcome: only "held by" is a refusal', () => {
  const run = (exitCode: number, stdout: string, stderr = '') => claimsOutcome('web:SN-9', { exitCode, stdout, stderr })
  expect(run(0, 'claimed web:SN-9 for s1\n')).toEqual({ kind: 'ok', text: 'claimed web:SN-9 for s1' })
  expect(run(1, 'web:SN-9: held by s2 since 2026-11-25 10:00, until 2026-11-25 14:00\n')).toEqual({
    kind: 'held',
    text: 'web:SN-9: held by s2 since 2026-11-25 10:00, until 2026-11-25 14:00',
  })
  expect(run(1, WSL).kind).toBe('notRun')
  expect(run(1, '', 'mkdir: cannot create directory')).toEqual({ kind: 'notRun', text: 'mkdir: cannot create directory' })
  expect(run(2, '', 'claims: bad key')).toEqual({ kind: 'failed', text: 'exit 2: claims: bad key' })
  expect(run(127, '', 'bash: claims.sh: No such file or directory').kind).toBe('notRun')
  // A "held by" line with another exit code is not a refusal.
  expect(run(124, 'web:SN-9: held by s2').kind).toBe('notRun')
  expect(run(-1, '', '')).toEqual({ kind: 'notRun', text: 'exit -1' })
  expect(claimsOutcome('web:SN-9', { error: 'spawn bash ENOENT\nstack' })).toEqual({ kind: 'notRun', text: 'spawn bash ENOENT' })
})

test('lane: bad input is refused and writes nothing; a ledger that does not parse is left alone', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const before = w.files.get(LEDGER)
  expect(String((await $.tool.call(LANE({ action: 'nope', ticket: 'SN-1' }))).result)).toMatch(/action must be claim, update or release/)
  expect(String((await $.tool.call(LANE({ action: 'claim', ticket: 'bad ticket' }))).result)).toMatch(/ticket is needed/)
  expect(String((await $.tool.call({ tool: 'mcp__ops-board__lane', action: 'claim', ticket: 'SN-1' } as unknown as ToolCallArgs)).result)).toMatch(/repo is needed/)
  expect(w.files.get(LEDGER)).toBe(before)
  expect(w.calls.filter(a => (a[1] ?? '').endsWith('/claims.sh'))).toHaveLength(0)
  w.files.set(LEDGER, 'broken')
  const r = await $.tool.call(LANE({ action: 'update', ticket: 'SN-7' }))
  expect(String(r.result)).toMatch(/does not parse; it is left as it is/)
  expect(w.files.get(LEDGER)).toBe('broken')
  expect(w.calls.filter(a => a[2] === 'rmdir "$1"').length).toBe(w.calls.filter(a => a[2] === 'mkdir "$1"').length)
})

// ---------- the bash of the scripts ----------

/** The program that ran claims.sh for one lane claim. */
async function claimBash($: { tool: { call: (a: ToolCallArgs) => Promise<unknown> } }, w: { calls: string[][] }): Promise<string | undefined> {
  await $.tool.call(LANE({ action: 'claim', ticket: 'SN-9', session: 's1' }))
  return w.calls.find(a => (a[1] ?? '').endsWith('/.claude/claims.sh'))?.[0]
}

test('bash: CLAUDE_CODE_GIT_BASH_PATH comes first', async ($, on) => {
  const w = world(on, { env: { HOME, CLAUDE_CODE_GIT_BASH_PATH: 'D:/Tools/Git/bin/bash.exe' }, gitBash: true })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await claimBash($, w)).toBe('D:/Tools/Git/bin/bash.exe')
})

test('bash: a Windows home with Git Bash runs Git Bash, not the bash on PATH (WSL)', async ($, on) => {
  const w = world(on, { env: { USERPROFILE: 'C:\\Users\\me' }, gitBash: true })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await claimBash($, w)).toBe('C:/Program Files/Git/bin/bash.exe')
  // The decision and event scripts and the file commands run with it too.
  expect(w.calls.filter(a => a[1] === '-c' || (a[1] ?? '').endsWith('/.claude/events.sh')).every(a => a[0] === 'C:/Program Files/Git/bin/bash.exe')).toBe(true)
  expect(w.calls.some(a => a[0] === 'bash' || a[0] === 'mkdir')).toBe(false)
})

test('bash: a Windows home without Git Bash runs bash', async ($, on) => {
  const w = world(on, { env: { USERPROFILE: 'C:/Users/me' } })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await claimBash($, w)).toBe('bash')
  expect(w.asked).toContain(GIT_BASH_PATH)
})

test('bash: a POSIX home runs bash and does not look for Git Bash', async ($, on) => {
  const w = world(on, { gitBash: true })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await claimBash($, w)).toBe('bash')
  expect(w.asked).not.toContain(GIT_BASH_PATH)
})
