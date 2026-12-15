import { expect, mock, test } from 'claude-code/testing'
import type { On, ToolCallArgs } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { dayOf } from '../hooks/register'

// Nothing sits beneath the plugin: these hooks stand for the engine and gh.

type Gh = { exitCode: number; stdout: string; stderr: string }
const ok = (j: unknown): Gh => ({ exitCode: 0, stdout: JSON.stringify(j), stderr: '' })

const RED = {
  state: 'OPEN',
  mergeable: 'MERGEABLE',
  mergeStateStatus: 'BLOCKED',
  url: 'https://github.com/o/r/pull/5',
  title: 'Fix it',
  baseRefName: 'main',
  headRefName: 'feat',
  isDraft: false,
  author: { login: 'me' },
  statusCheckRollup: [
    {
      __typename: 'CheckRun',
      name: 'test',
      status: 'COMPLETED',
      conclusion: 'FAILURE',
      detailsUrl: 'https://github.com/o/r/actions/runs/777/job/1',
    },
    { __typename: 'CheckRun', name: 'lint', status: 'COMPLETED', conclusion: 'SUCCESS' },
  ],
}
const GREEN = { ...RED, mergeStateStatus: 'CLEAN', statusCheckRollup: [{ __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'SUCCESS' }] }
const PENDING = { ...RED, statusCheckRollup: [{ __typename: 'CheckRun', name: 'test', status: 'IN_PROGRESS' }] }

const CONFLICT = { ...GREEN, mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY' }

type World = {
  clock: ReturnType<typeof mock.clock>
  prompts: string[]
  toasts: string[]
  notes: string[]
  statuses: (string | undefined)[]
  gh: { pr: unknown; runs: unknown[]; rateLimited: boolean; calls: string[][] }
  /** True: the kill switch file ~/.claude/autonomy.off exists. */
  off: boolean
  /** What a Bash call beneath the plugin answers. */
  bash: Record<string, unknown>
  /** The login `gh api user` gives; undefined: gh fails. */
  me: string | undefined
  /** What `gh repo view --json squashMergeAllowed,...` gives; undefined: gh fails. */
  repo: { squashMergeAllowed: boolean; mergeCommitAllowed: boolean; rebaseMergeAllowed: boolean } | undefined
  /** True: ~/.claude/decisions.sh exists. */
  script: boolean
  /** The argv of each `decisions.sh add` call, after `add`. */
  decisions: string[][]
  /** The event lines written to ~/.claude/autonomy/events.jsonl. */
  events: Record<string, unknown>[]
  /** Runs inside prompt.submit, before it answers: the real engine can start (and end) the turn there. */
  onSubmit?: (text: string) => Promise<void>
  /** A drop reason: another mod drops each prompt (for example the shared cap of memory-governor). */
  drop?: string
  /** True: the event write throws (a full disk, no bash). */
  eventsFail?: boolean
  /** The plugin store, shared by every session. A test writes to it as another session would. */
  store: Map<string, unknown>
}

/** The paths of the engine can use `\` on Windows. */
const slash = (p: string) => p.split('\\').join('/')

function world(on: On, opts: { now?: number; store?: Record<string, unknown> } = {}): World {
  const w: World = {
    clock: mock.clock(on, { now: opts.now ?? 0 }),
    prompts: [],
    toasts: [],
    notes: [],
    statuses: [],
    gh: { pr: RED, runs: [], rateLimited: false, calls: [] },
    off: false,
    bash: { result: { stdout: 'ok', stderr: '', interrupted: false } },
    me: 'me',
    repo: { squashMergeAllowed: true, mergeCommitAllowed: true, rebaseMergeAllowed: false },
    script: false,
    decisions: [],
    events: [],
    store: new Map(),
  }
  // The store of all sessions, as one file: a write keeps only what JSON keeps.
  for (const [k, v] of Object.entries(opts.store ?? {})) w.store.set(k, v)
  on('store.get', (_, e) => ({ value: w.store.get(e.key) }))
  on('store.set', (_, e) => {
    w.store.set(e.key, JSON.parse(JSON.stringify(e.value ?? null)) as unknown)
    return { value: undefined }
  })
  on('store.delete', (_, e) => {
    w.store.delete(e.key)
    return { value: undefined }
  })
  on('store.keys', () => ({ value: [...w.store.keys()] }))
  mock.env(on, { HOME: '/home/me' })
  on('fs.exists', (_, e) => {
    const p = slash(e.path)
    return { value: (w.off && p.endsWith('/home/me/.claude/autonomy.off')) || (w.script && p.endsWith('/home/me/.claude/decisions.sh')) }
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('command.register', () => ({ value: { command: 'ci-watch' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__ci-watch__watch' } }))
  // The line goes to a file for the status-pane mod, not to ui.status.
  on('fs.write', (_, e) => {
    if (e.path.split('\\').join('/').endsWith('/.claude/status-lines/ci-watch.txt')) w.statuses.push(e.text === '' ? undefined : e.text)
    return { value: undefined }
  })
  on('ui.toast', (_, e) => {
    w.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.notify', (_, e) => {
    w.notes.push(e.text)
    return { value: { isSent: true as const, channel: 'terminal_bell' } }
  })
  on('prompt.submit', async (_, e) => {
    if (w.drop !== undefined) return { drop: w.drop }
    w.prompts.push(e.text)
    if (w.onSubmit) await w.onSubmit(e.text)
    return { text: e.text }
  })
  on('process.run', (_, e) => {
    const argv = [...e.argv]
    w.gh.calls.push(argv)
    const done = (stdout = '', exitCode = 0) => ({ value: { exitCode, stdout, stderr: exitCode ? 'no' : '', isStdoutTruncated: false, isStderrTruncated: false } })
    if (argv[0] === 'git' && argv.includes('remote')) return done('git@github.com:o/r.git\n')
    if (argv[0] === 'bash' && argv[1] === '-c' && argv[3] === 'ci-watch-event') {
      if (w.eventsFail) throw new Error('disk full')
      w.events.push(JSON.parse(argv[5] ?? '{}') as Record<string, unknown>)
      return done()
    }
    if (argv[0] === 'bash' && slash(argv[1] ?? '').endsWith('/.claude/decisions.sh') && argv[2] === 'add') {
      w.decisions.push(argv.slice(3))
      return done(`${argv[4]}\n`)
    }
    if (argv[0] !== 'gh') return done('', 1)
    // The world has one PR: a lookup by branch or by number gives its state too.
    const state = (w.gh.pr as { state?: string }).state ?? 'OPEN'
    let r: Gh
    if (w.gh.rateLimited) r = { exitCode: 1, stdout: '', stderr: 'HTTP 403: API rate limit exceeded' }
    else if (argv[1] === 'run' && argv[2] === 'list') r = ok(w.gh.runs)
    else if (argv[1] === 'repo' && argv[2] === 'view') r = w.repo ? ok(w.repo) : { exitCode: 1, stdout: '', stderr: 'no repo' }
    else if (argv[1] === 'api' && argv[2] === 'user') r = w.me ? { exitCode: 0, stdout: `${w.me}\n`, stderr: '' } : { exitCode: 1, stdout: '', stderr: 'no auth' }
    else if (argv.includes('-R')) r = ok(w.gh.pr)
    else if (argv[3] === '--json' && argv[4]?.includes('headRefName')) r = ok({ number: 5, url: 'https://github.com/o/r/pull/5', headRefName: 'feat', state })
    else r = ok({ number: 5, url: 'https://github.com/o/r/pull/5', state })
    return { value: { ...r, isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('tool.call', () => w.bash as { result: unknown })
  return w
}

const START = { cwd: '/repo', surface: 'terminal' as const, isInteractive: true }
const RUN = { origin: { kind: 'composer' as const }, presentation: { isFullscreen: false, columns: 80 } }

test('add, then a red check starts a turn with the failed check and run id', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const added = await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  expect(added.text).toContain('now watching o/r#5')

  await $.command.run({ command: 'ci-watch', args: 'check', ...RUN })
  await w.clock.advance(1)
  const listed = await $.command.run({ command: 'ci-watch', args: 'list', ...RUN })
  expect(listed.text).toContain('o/r#5 red')
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('ci-watch: o/r#5 is red. Failed checks: test.')
  expect(w.prompts[0]).toContain('gh run view 777 --log-failed -R o/r')
  expect(w.statuses.at(-1)).toBe('ci 1 red')

  // The same red state does not start a second turn.
  await $.command.run({ command: 'ci-watch', args: 'check', ...RUN })
  await w.clock.advance(1)
  expect(w.prompts.length).toBe(1)
})

test('autoMerge false: green notifies without a turn; auto-merge on asks to merge', { options: { loop: 'off', autoMerge: false } }, async ($, on) => {
  const w = world(on)
  w.gh.pr = GREEN
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add https://github.com/o/r/pull/5', ...RUN })
  await $.command.run({ command: 'ci-watch', args: 'check', ...RUN })
  await w.clock.advance(1)
  expect(w.prompts.length).toBe(0)
  expect(w.toasts).toContain('o/r#5 is green')

  await $.command.run({ command: 'ci-watch', args: 'auto-merge 5 on', ...RUN })
  await $.command.run({ command: 'ci-watch', args: 'check', ...RUN })
  await w.clock.advance(1)
  expect(w.prompts[0]).toContain('ci-watch: o/r#5 is green and clean, and every auto-merge condition holds')
  expect(w.prompts[0]).toContain('`gh pr merge 5 -R o/r --squash --delete-branch`')
  expect(w.prompts[0]).not.toContain('decision record')
})

test('a sleep-poll loop is denied and the PR is watched; allow-poll lets it run', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const denied = await $.tool.call({ tool: 'Bash', command: 'while true; do gh pr checks 5 -R o/r; sleep 30; done' })
  expect(denied.text ?? denied.deny).toContain('ci-watch watches o/r#5 and starts a turn when CI changes. Do not poll')

  const list = await $.command.run({ command: 'ci-watch', args: 'list', ...RUN })
  expect(list.text).toContain('o/r#5')

  await $.command.run({ command: 'ci-watch', args: 'allow-poll on', ...RUN })
  const ran = await $.tool.call({ tool: 'Bash', command: 'gh run watch 777' })
  expect(ran.deny).toBeUndefined()
  expect(w.prompts.length).toBe(0)
})

test('a successful git push adds the branch PR and tells the model', async ($, on) => {
  world(on)
  await $.session.start(START)
  const ran = await $.tool.call({ tool: 'Bash', command: 'cd ~/code/r && git push -u origin HEAD' })
  expect(ran.context?.join(' ')).toContain('ci-watch now watches o/r#5')
  const list = await $.command.run({ command: 'ci-watch', args: 'list', ...RUN })
  expect(list.text).toContain('o/r#5 not checked yet')
})

test('the watch tool adds a PR (the interop path for other mods)', async ($, on) => {
  world(on)
  await $.session.start(START)
  const r = await $.tool.call({ tool: 'mcp__ci-watch__watch', pr: 'o/r#9' } as unknown as ToolCallArgs)
  expect(String(r.result)).toContain('ci-watch now watches o/r#9')
})

test('the 90 s timer polls; a rate limit doubles the interval and shows it', async ($, on) => {
  const w = world(on)
  const clock = w.clock
  w.gh.pr = PENDING
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })

  await clock.advance(90_000)
  expect(w.statuses.at(-1)).toBe('ci 1 pending')

  w.gh.rateLimited = true
  await clock.advance(90_000)
  expect(w.statuses.at(-1)).toBe('ci 1 pending · rate-limited, next in 3m')

  w.gh.rateLimited = false
  w.gh.pr = RED
  await clock.advance(180_000)
  expect(w.prompts.length).toBe(1)
  expect(w.statuses.at(-1)).toBe('ci 1 red')
})

// The option fix_turns: `on` (the default) starts the fix turn, `off` only reports.
const check = async ($: Engine, w: World) => {
  await $.command.run({ command: 'ci-watch', args: 'check', ...RUN })
  await w.clock.advance(1)
}

test('fix_turns on: a conflict starts a turn, with no toast', { options: { fix_turns: 'on', loop: 'off' } }, async ($, on) => {
  const w = world(on)
  w.gh.pr = CONFLICT
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.prompts).toEqual([
    'ci-watch: o/r#5 has merge conflicts with main. Fetch origin, rebase onto (or merge) origin/main, resolve the conflicts, run the tests, and push.',
  ])
  expect(w.toasts).toEqual([])
  expect(w.notes).toEqual([])
})

test('fix_turns off: red CI gets a toast and a notification, and no turn', { options: { fix_turns: 'off' } }, async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const added = await $.tool.call({ tool: 'mcp__ci-watch__watch', pr: 'o/r#5' } as unknown as ToolCallArgs)
  expect(String(added.result)).toContain('ci-watch now watches o/r#5 and reports red CI and conflicts with a notification (it starts no fix turn')
  await check($, w)
  expect(w.prompts).toEqual([])
  expect(w.toasts).toEqual(['o/r#5 is red: test'])
  expect(w.notes).toEqual(['o/r#5 is red: test'])
  expect(w.statuses.at(-1)).toBe('ci 1 red')

  // The same red state does not report again.
  await check($, w)
  expect(w.toasts.length).toBe(1)
})

test('fix_turns off: a conflict gets a toast and a notification, and no turn', { options: { fix_turns: 'off' } }, async ($, on) => {
  const w = world(on)
  w.gh.pr = CONFLICT
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.prompts).toEqual([])
  expect(w.toasts).toEqual(['o/r#5 has merge conflicts'])
  expect(w.notes).toEqual(['o/r#5 has merge conflicts'])
})

test('fix_turns off: the green path does not change', { options: { fix_turns: 'off', loop: 'off', autoMerge: false } }, async ($, on) => {
  const w = world(on)
  w.gh.pr = GREEN
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.prompts).toEqual([])
  expect(w.toasts).toEqual(['o/r#5 is green'])
  expect(w.notes).toEqual(['o/r#5 is green'])

  await $.command.run({ command: 'ci-watch', args: 'auto-merge 5 on', ...RUN })
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('Run the `merge-when-green` skill steps for it now')
})

test('the watch tool can switch auto-merge on for the PR', async ($, on) => {
  world(on)
  await $.session.start(START)
  const r = await $.tool.call({ tool: 'mcp__ci-watch__watch', pr: 'o/r#9', auto_merge: true } as unknown as ToolCallArgs)
  expect(String(r.result)).toContain('Auto-merge is on')
  const list = await $.command.run({ command: 'ci-watch', args: 'list', ...RUN })
  expect(list.text).toContain('o/r#9')
  expect(list.text).toContain('(auto-merge on)')
})

// ---------- the lane loop (option loop, default on) ----------

const redRun = (id: number) => ({
  ...RED,
  statusCheckRollup: [
    { __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'FAILURE', detailsUrl: `https://github.com/o/r/actions/runs/${id}/job/1` },
  ],
})
const MERGED = { ...GREEN, state: 'MERGED', title: '[SN-12] Fix it', mergeCommit: { oid: 'abc1234def567' } }
const deployRun = (status: string, conclusion: string) => [
  { databaseId: 901, status, conclusion, workflowName: 'Deploy staging', url: 'https://github.com/o/r/actions/runs/901' },
  { databaseId: 900, status: 'completed', conclusion: 'failure', workflowName: 'lint', url: 'https://github.com/o/r/actions/runs/900' },
]
const list = async ($: Engine) => (await $.command.run({ command: 'ci-watch', args: 'list', ...RUN })).text ?? ''

test('loop: fix tries count to 40, then one last turn writes a decision record', async ($, on) => {
  const w = world(on)
  w.gh.pr = redRun(700)
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  w.gh.pr = CONFLICT
  await check($, w)
  expect(w.prompts.length).toBe(2)
  expect(w.prompts[0]).toContain('This is fix try 1 of 40 for o/r#5. Before the fix: read ~/.claude/ci-lessons/o-r.md when it exists, then read the failed log')
  expect(w.prompts[0]).toContain('add one entry to ~/.claude/ci-lessons/o-r.md')
  expect(w.prompts[0]).toContain('Write `next` on the ticket row: "CI watch: fix try 1 of 40".')
  expect(w.prompts[0]).not.toContain('fresh subagent')
  expect(w.prompts[1]).toContain('has merge conflicts with main')
  expect(w.prompts[1]).toContain('fix try 2 of 40')
  expect(w.prompts[1]).toContain('do this try in a fresh subagent (the Agent tool, not a fork)')
  expect(await list($)).toContain('o/r#5 conflict (fix try 2 of 40)')

  // The same red check each time: the tries go on to the limit.
  for (let i = 3; i <= 40; i++) {
    w.gh.pr = redRun(700 + i)
    await check($, w)
  }
  expect(w.prompts.length).toBe(40)
  expect(w.prompts[39]).toContain('fix try 40 of 40')

  w.gh.pr = redRun(779)
  await check($, w)
  expect(w.prompts.length).toBe(41)
  const last = w.prompts[40] ?? ''
  expect(last).toContain('o/r#5 is red again after 40 automatic fix tries. Stop fixing it')
  expect(last).toContain('Mark the ticket needs-you.')
  const rec = JSON.parse(/(\{"id".*?\}) Mark/.exec(last)?.[1] ?? '{}')
  expect(Object.keys(rec)).toEqual(['id', 'ticket', 'question', 'options', 'default', 'deadline', 'reversible'])
  expect(rec.options.length).toBe(2)
  expect(rec.options).toContain(rec.default)

  // After the last turn: a toast only, no more turns.
  w.gh.pr = redRun(780)
  await check($, w)
  expect(w.prompts.length).toBe(41)
  expect(w.toasts.at(-1)).toBe('o/r#5 is red; ci-watch stopped fixing it after 40 tries')
  expect(await list($)).toContain('stopped: needs-you')
})

test('loop: the kill switch file stops every turn and says nothing; the event waits', async ($, on) => {
  const w = world(on)
  w.off = true
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  await check($, w)
  expect(w.prompts).toEqual([])
  expect(w.toasts).toEqual([])
  expect(w.notes).toEqual([])
  expect(await list($)).toContain('kill switch on')

  w.off = false
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('fix try 1 of 40')
})

test('the kill switch also holds the turns of loop off', { options: { loop: 'off' } }, async ($, on) => {
  const w = world(on)
  w.off = true
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.prompts).toEqual([])
  w.off = false
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).not.toContain('fix try')
})

test('loop: the daily cap of 1000 turns stores one decision record and resets at local midnight', async ($, on) => {
  const now = new Date(2026, 10, 25, 23, 50).getTime()
  const w = world(on, { now, store: { 'loop/day': { day: dayOf(now), count: 999 } } })
  w.gh.pr = redRun(777)
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(await list($)).toContain('1000 of 1000 automatic turns today')

  w.gh.pr = CONFLICT
  await check($, w)
  await check($, w)
  expect(w.prompts.length).toBe(1)
  const capped = w.toasts.filter(t => t.includes('daily cap reached'))
  expect(capped.length).toBe(1)
  const shown = await list($)
  expect(shown).toContain('decision: {"id":"ci-watch-cap-')
  expect(shown).toContain('"question":"daily cap reached')
  expect(shown).toContain('"reversible":true')

  // Past local midnight the held conflict starts its turn.
  await w.clock.advance(15 * 60_000)
  expect(w.prompts.length).toBe(2)
  expect(w.prompts[1]).toContain('has merge conflicts')
  expect(await list($)).toContain('1 of 1000 automatic turns today')
})

test('loop: the merge turn names the repo rule as final; a refused merge gets a decision record', async ($, on) => {
  const w = world(on)
  w.gh.pr = { ...GREEN, title: '[SN-12] Fix it' }
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await $.command.run({ command: 'ci-watch', args: 'auto-merge 5 on', ...RUN })
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('ci-watch: o/r#5 is green and clean, and every auto-merge condition holds')
  expect(w.prompts[0]).toContain('Never add --admin')
  expect(w.prompts[0]).toContain('the refusal is final')

  w.bash = { deny: 'a deny rule: o/r#5 review required' }
  const ran = await $.tool.call({ tool: 'Bash', command: 'gh pr merge 5 -R o/r --squash' })
  expect(ran.deny).toContain('a deny rule: o/r#5 review required')
  expect(ran.deny).toContain('ci-watch: the merge of o/r#5 was refused')
  expect(ran.deny).toContain('do not retry and do not work around it')
  expect(ran.deny).toContain('"ticket":"SN-12"')
  expect(ran.deny).toContain('Mark the ticket needs-you.')
  expect(await list($)).toContain('merge refused')

  // No new merge turn for the refused PR.
  w.gh.pr = PENDING
  await check($, w)
  w.gh.pr = GREEN
  await check($, w)
  expect(w.prompts.length).toBe(1)
})

test('loop: a merge starts the deploy watch; success starts verify, its end starts close and cleanup', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  w.gh.pr = MERGED
  await check($, w)
  expect(w.toasts).toContain('o/r#5 is merged; ci-watch watches its deploy')
  expect(w.prompts).toEqual([])

  w.gh.runs = deployRun('in_progress', '')
  await check($, w)
  expect(w.prompts).toEqual([])
  expect(w.gh.calls.some(c => c.join(' ').startsWith('gh run list --commit abc1234def567 -R o/r'))).toBe(true)
  expect(w.statuses.at(-1)).toBe('ci 1 deploying')

  w.gh.runs = deployRun('completed', 'success')
  await check($, w)
  expect(w.prompts.length).toBe(1)
  const verify = w.prompts[0] ?? ''
  expect(verify).toContain('ci-watch: verify o/r#5 on staging.')
  expect(verify).toContain('Run the `deploy` skill steps for this PR on staging')
  expect(verify).toContain('attach the evidence')
  expect(verify).toContain('the ticket SN-12')

  await $.turn.start({ text: verify, turnId: 't-verify' })
  await $.turn.complete({ turnId: 't-verify', answer: 'verified on staging', durationMs: 1, isAborted: false, reason: 'answer' })
  await w.clock.advance(1)
  expect(w.prompts.length).toBe(2)
  expect(w.prompts[1]).toContain('ci-watch: close and clean up after o/r#5. The verify turn ended.')
  expect(w.prompts[1]).toContain('close the ticket SN-12 (the ticket-closer mod asks first)')
  expect(w.prompts[1]).toContain('Run the `cleanup` skill rules for this lane')
  expect(await list($)).toContain('0 PR(s) watched')
})

test('loop: a failed deploy is deploy fix try N of 3 on a follow-up PR, which takes over the count', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  w.gh.pr = MERGED
  await check($, w)
  w.gh.runs = deployRun('completed', 'failure')
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('ci-watch: the deploy of o/r#5 failed: run "Deploy staging"')
  expect(w.prompts[0]).toContain('This is deploy fix try 1 of 3.')
  expect(w.prompts[0]).toContain('gh run view 901 --log-failed -R o/r')
  expect(w.prompts[0]).toContain('follows "o/r#5"')

  // The follow-up PR is open.
  w.gh.pr = PENDING
  const r = await $.tool.call({ tool: 'mcp__ci-watch__watch', pr: 'o/r#6', auto_merge: true, follows: 'o/r#5' } as unknown as ToolCallArgs)
  expect(String(r.result)).toContain('It takes over the deploy fix tries of o/r#5: 1 of 3 used.')
  const shown = await list($)
  expect(shown).toContain('o/r#6 not checked yet (deploy fix try 1 of 3, auto-merge on)')
  expect(shown).not.toContain('o/r#5')
})

test('loop: a failed deploy after 3 deploy fix tries writes a decision record; CI fix tries do not count', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  for (const id of [777, 778, 779, 780]) {
    w.gh.pr = redRun(id)
    await check($, w)
  }
  w.gh.pr = MERGED
  await check($, w)
  w.gh.runs = deployRun('completed', 'failure')
  await check($, w)
  expect(w.prompts.length).toBe(5)
  expect(w.prompts[4]).toContain('This is deploy fix try 1 of 3.')

  // The third follow-up PR merged and its deploy fails too.
  const key = [...w.store.keys()].find(k => k.endsWith('o/r#5')) ?? ''
  w.store.set(key, { ...(w.store.get(key) as object), phase: 'deploy', deployTries: 3 })
  await check($, w)
  expect(w.prompts.length).toBe(6)
  expect(w.prompts[5]).toContain('ci-watch: the deploy of o/r#5 failed again after 3 automatic fix tries')
  expect(w.prompts[5]).toContain('"ticket":"SN-12"')
  expect(w.prompts[5]).toContain('Mark the ticket needs-you.')
  expect(await list($)).toContain('0 PR(s) watched')
})

test('loop: no deploy run in 20 minutes goes straight to close and cleanup', async ($, on) => {
  const w = world(on)
  w.gh.runs = [{ databaseId: 900, status: 'completed', conclusion: 'success', workflowName: 'tests' }]
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  w.gh.pr = MERGED
  await check($, w)
  await w.clock.advance(10 * 60_000)
  expect(w.prompts).toEqual([])
  await w.clock.advance(12 * 60_000)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('No deploy workflow ran for abc1234 in 20 minutes')
  expect(w.prompts[0]).toContain('cleanup')
})

test('loop off: a merged PR leaves the list, as before', { options: { loop: 'off' } }, async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  w.gh.pr = MERGED
  await check($, w)
  expect(w.toasts).toContain('o/r#5 is merged; ci-watch stopped watching it')
  expect(await list($)).toContain('0 PR(s) watched')
  expect(w.gh.calls.some(c => c[1] === 'run')).toBe(false)
})

test('loop: the same failed checks again do not stop the tries; the turn asks for another approach', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  for (const id of [777, 778, 779]) {
    w.gh.pr = redRun(id)
    await check($, w)
  }
  expect(w.prompts.length).toBe(3)
  expect(w.prompts[1]).not.toContain('turns in a row')
  expect(w.prompts[2]).toContain('fix try 3 of 40')
  expect(w.prompts[2]).toContain('The same checks failed at 3 turns in a row')
  expect(w.prompts[2]).toContain('use another approach')
  expect(w.prompts[2]).not.toContain('Stop fixing it')
})

test('loop: a watch that stopped at the old limit of 3 goes on', async ($, on) => {
  const w = world(on)
  w.gh.pr = redRun(777)
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  const key = [...w.store.keys()].find(k => k.endsWith('o/r#5')) ?? ''
  w.store.set(key, { ...(w.store.get(key) as object), tries: 3, gaveUp: true })
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('fix try 4 of 40')
  expect(await list($)).not.toContain('stopped: needs-you')
})

// ---------- auto-merge of your own PRs (option autoMerge, default true) ----------

test('autoMergeSkip: a repo on the list gets no merge turn, and one PR can still ask for it', { options: { autoMergeSkip: 'x/y, O/*' } }, async ($, on) => {
  const w = world(on)
  w.gh.pr = GREEN
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.prompts.length).toBe(0)
  expect(w.toasts).toContain('o/r#5 is green')
  expect(await list($)).toContain('Not in: x/y, o/* (option autoMergeSkip).')

  await $.command.run({ command: 'ci-watch', args: 'auto-merge o/r#5 on', ...RUN })
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('`gh pr merge 5 -R o/r --squash --delete-branch`')
})

test('autoMerge: your green, clean PR starts the merge turn with no ask, a toast and a status line', async ($, on) => {
  const w = world(on)
  w.gh.pr = GREEN
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('Run the `merge-when-green` skill steps for it now, with no question to the user')
  expect(w.prompts[0]).toContain('`gh pr merge 5 -R o/r --squash --delete-branch`')
  expect(w.prompts[0]).toContain('Mark the ticket needs-you.')
  expect(w.toasts).toContain('o/r#5 is green: ci-watch merges it (--squash)')
  expect(w.statuses.at(-1)).toBe('ci 1 green · o/r#5 merging')
  expect(await list($)).toContain('auto-merge on: ci-watch merges your own green, clean PRs')

  // The same state starts no second merge turn.
  await check($, w)
  expect(w.prompts.length).toBe(1)
})

test('autoMerge: a draft, a PR of someone else, a block and requested changes only get a toast', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  w.gh.pr = { ...GREEN, isDraft: true }
  await check($, w)
  expect(w.toasts.at(-1)).toContain('o/r#5 is green; ci-watch does not merge it: the PR is a draft')
  expect(w.statuses.at(-1)).toContain('o/r#5 held: the PR is a draft')
  w.gh.pr = { ...GREEN, author: { login: 'someone' } }
  await check($, w)
  expect(w.toasts.at(-1)).toContain('the PR is by @someone, not by you')
  w.gh.pr = { ...GREEN, mergeStateStatus: 'BLOCKED', reviewDecision: 'CHANGES_REQUESTED' }
  await check($, w)
  expect(w.toasts.at(-1)).toContain('mergeStateStatus is BLOCKED, not CLEAN; a reviewer requested changes')
  expect(w.prompts).toEqual([])

  // The block goes: the merge turn starts.
  w.gh.pr = GREEN
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('every auto-merge condition holds')
})

test('autoMerge: a green PR that only a branch rule blocks gets one turn for each head commit, with the repo files as the rule', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  const blocked = { ...GREEN, mergeStateStatus: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED', headRefOid: 'aaa111' }
  w.gh.pr = blocked
  await check($, w)
  expect(w.prompts.length).toBe(1)
  const turn = w.prompts[0] ?? ''
  expect(turn).toContain('ci-watch: o/r#5 is green')
  expect(turn).toContain('mergeStateStatus is BLOCKED')
  expect(turn).toContain("Read the repo's CLAUDE.md and AGENTS.md")
  expect(turn).toContain('Add no flag that the files do not name')
  expect(turn).toContain('do not merge and do not work around the branch rule')
  expect(turn).not.toContain('--admin')
  expect(turn).toContain('ci-watch-o-r-5-merge-held')
  expect(w.toasts.at(-1)).toContain('o/r#5 is green; ci-watch does not merge it: mergeStateStatus is BLOCKED, not CLEAN')
  expect(w.events.map(e => e.event).slice(-2)).toEqual(['hold', 'rule-turn-started'])
  const holds = () => w.events.filter(e => e.event === 'hold').length
  expect(holds()).toBe(1)

  // A check runs again on the same head commit: the same hold says nothing a second time.
  w.gh.pr = { ...PENDING, headRefOid: 'aaa111' }
  await check($, w)
  w.gh.pr = blocked
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(holds()).toBe(1)

  // A new head commit: one more turn.
  w.gh.pr = { ...PENDING, headRefOid: 'bbb222' }
  await check($, w)
  w.gh.pr = { ...blocked, headRefOid: 'bbb222' }
  await check($, w)
  expect(w.prompts.length).toBe(2)
  expect(holds()).toBe(2)
})

test('autoMerge: no merge rule file; a repo with squash off gets --merge; an unknown repo method, or a production release, holds the merge', async ($, on) => {
  const w = world(on)
  w.repo = { squashMergeAllowed: false, mergeCommitAllowed: true, rebaseMergeAllowed: true }
  w.gh.pr = GREEN
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('`gh pr merge 5 -R o/r --merge --delete-branch`')
  expect(w.gh.calls.some(c => c[1] === 'repo' && c[2] === 'view' && c[3] === 'o/r')).toBe(true)

  // gh cannot say which methods the repo allows: a hold, in a new sign of the signature.
  w.repo = undefined
  await $.command.run({ command: 'ci-watch', args: 'remove 5', ...RUN })
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.toasts.at(-1)).toContain('ci-watch cannot tell which merge method the repo allows')
  expect(w.prompts.length).toBe(1)
  w.repo = { squashMergeAllowed: true, mergeCommitAllowed: true, rebaseMergeAllowed: false }
  await $.command.run({ command: 'ci-watch', args: 'remove 5', ...RUN })
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  w.prompts.length = 0

  // An explicit auto-merge on a release PR: a turn says why, with a decision record.
  w.gh.pr = { ...GREEN, baseRefName: 'production' }
  await $.command.run({ command: 'ci-watch', args: 'auto-merge 5 on', ...RUN })
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('ci-watch: o/r#5 is green, but ci-watch does not merge it')
  expect(w.prompts[0]).toContain('production release')
  expect(w.prompts[0]).toContain('Do not merge it')
  expect(w.prompts[0]).toContain('"id":"ci-watch-o-r-5-merge-held"')
})

test('autoMerge: the kill switch holds the merge in silence, and the merge runs when it goes', async ($, on) => {
  const w = world(on)
  w.off = true
  w.gh.pr = GREEN
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.prompts).toEqual([])
  expect(w.toasts).toEqual([])
  expect(w.statuses.at(-1)).toContain('o/r#5 held: the kill switch')

  w.off = false
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('every auto-merge condition holds')
})

test('autoMerge: /ci-watch auto-merge <pr> off keeps one PR out', async ($, on) => {
  const w = world(on)
  w.gh.pr = GREEN
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'auto-merge 5 off', ...RUN })
  await check($, w)
  expect(w.prompts).toEqual([])
  expect(w.toasts).toEqual(['o/r#5 is green'])
  expect(await list($)).toContain('(auto-merge off)')
})

// ---------- 0.7.0: the close step, the lease, flaky checks, turn accounting, decisions and events ----------

const T0 = new Date(2026, 11, 9, 10, 0).getTime()

test('loop: the verify turn that starts and ends inside prompt.submit (the real order) leads to the close turn', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  w.gh.pr = MERGED
  await check($, w)
  // The engine starts the turn before $.prompt.submit answers, so turn.start sees the store as it is then.
  w.onSubmit = async text => {
    if (!text.includes('ci-watch: verify')) return
    await $.turn.start({ text, turnId: 't-verify' })
    await $.turn.complete({ turnId: 't-verify', answer: 'verified on staging', durationMs: 1, isAborted: false, reason: 'answer' })
  }
  w.gh.runs = deployRun('completed', 'success')
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('ci-watch: verify o/r#5 on staging.')
  w.onSubmit = undefined
  await check($, w)
  expect(w.prompts.length).toBe(2)
  expect(w.prompts[1]).toContain('ci-watch: close and clean up after o/r#5. The verify turn ended.')
  expect(await list($)).toContain('0 PR(s) watched')
  expect(w.events.map(x => x.event)).toEqual(['watch-added', 'merged', 'verify-asked', 'closed'])
})

test('loop: a verify turn that does not end in 30 minutes starts the close turn, not verified, with one decision record', async ($, on) => {
  const w = world(on, { now: T0 })
  w.script = true
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  w.gh.pr = MERGED
  await check($, w)
  w.gh.runs = deployRun('completed', 'success')
  await check($, w)
  expect(w.prompts.length).toBe(1)
  // No turn.start came for it (the turn never ran, or its text did not match).
  await w.clock.advance(29 * 60_000)
  expect(w.prompts.length).toBe(1)
  // The poll every 90 s after the 30 minutes.
  await w.clock.advance(3 * 60_000)
  expect(w.prompts.length).toBe(2)
  const close = w.prompts[1] ?? ''
  expect(close).toContain('ci-watch: close and clean up after o/r#5. Not verified: the staging verify did not end in 30 minutes.')
  expect(close).toContain('Do not close the ticket SN-12 as done.')
  expect(close).toContain('ci-watch wrote the decision record ci-watch-o-r-5-verify-timeout')
  expect(close).toContain('Run the `cleanup` skill rules for this lane')
  expect(w.decisions.length).toBe(1)
  const args = w.decisions[0] ?? []
  expect(args.slice(0, 4)).toEqual(['--id', 'ci-watch-o-r-5-verify-timeout', '--ticket', 'SN-12'])
  expect(args).toContain('a person verifies it')
  expect(args[args.indexOf('--deadline') + 1]).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/)
  expect(await list($)).toContain('0 PR(s) watched')
  // One more poll writes no second record and starts no second turn.
  await w.clock.advance(5 * 60_000)
  expect(w.prompts.length).toBe(2)
  expect(w.decisions.length).toBe(1)

  const names = w.events.map(x => x.event)
  expect(names).toEqual(['watch-added', 'merged', 'verify-asked', 'verify-timed-out', 'closed'])
  const ev = w.events[3] ?? {}
  expect(Object.keys(ev)).toEqual(['ts', 'src', 'event', 'repo', 'pr', 'session', 'detail'])
  expect(ev.src).toBe('ci-watch')
  expect(ev.repo).toBe('o/r')
  expect(ev.pr).toBe(5)
  expect(ev.session).toBe('s1')
  expect(String(ev.ts)).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
  expect((w.events[4]?.detail as { how?: string }).how).toBe('unverified')
})

test('loop: a verify turn that did not start puts the phase back, and the next poll asks again', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  w.gh.pr = MERGED
  await check($, w)
  w.gh.runs = deployRun('completed', 'success')
  w.drop = 'dropped by another mod'
  await check($, w)
  expect(w.prompts).toEqual([])
  expect(await list($)).toContain('o/r#5 merged, deploy watched')
  w.drop = undefined
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('ci-watch: verify o/r#5 on staging.')
})

const OLD = {
  sessionId: 's0',
  repo: 'o/r',
  number: 5,
  url: 'https://github.com/o/r/pull/5',
  title: 'Fix it',
  addedAt: T0 - 3600_000,
  checkedAt: T0 - 20 * 60_000,
  leaseUntil: T0 - 60_000,
  verdict: 'red',
  signature: 'red:old',
  tries: 2,
  // The working folder of the ended session: the folder of this test session.
  cwd: '/repo',
}
const claimOf = (w: World, key: string) => (w.store.get(key) as { claimBy?: string } | undefined)?.claimBy

test('lease: an entry of an ended session is claimed at session start, then adopted with its fix-try count', async ($, on) => {
  const legacy = { ...OLD, number: 7, url: 'https://github.com/o/r/pull/7', leaseUntil: undefined }
  const w = world(on, { now: T0, store: { 'watch/s0/o/r#5': OLD, 'watch/s0/o/r#7': legacy } })
  w.gh.pr = redRun(778)
  await $.session.start(START)
  // Step 1 only: the claim. The entry moves after a second read, at least one minute later.
  expect(await list($)).toContain('0 PR(s) watched')
  expect(claimOf(w, 'watch/s0/o/r#5')).toBe('s1')

  await w.clock.advance(90_000)
  expect(w.store.get('watch/s0/o/r#5')).toBeUndefined()
  const shown = await list($)
  expect(shown).toContain('o/r#5 red (fix try 3 of 40, adopted from an ended session)')
  // An entry with no lease (from before 0.7.0) is not adopted.
  expect(shown).not.toContain('o/r#7')
  expect(claimOf(w, 'watch/s0/o/r#7')).toBeUndefined()
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('This is fix try 3 of 40 for o/r#5.')
  const adopted = w.events.find(x => x.event === 'adopted')
  expect(adopted?.detail).toEqual({ from: 's0', phase: 'ci', tries: 2 })
  expect(adopted?.session).toBe('s1')
  expect(w.toasts).toContain('ci-watch adopted o/r#5 from an ended session')
  // The adopter renews the lease at each poll.
  const mine = w.store.get('watch/s1/o/r#5') as { leaseUntil?: number }
  expect(mine.leaseUntil).toBe(T0 + 90_000 + 15 * 60_000)
})

test('lease: when another session wrote its claim last, this session does not adopt the entry', async ($, on) => {
  const w = world(on, { now: T0, store: { 'watch/s0/o/r#5': OLD } })
  await $.session.start(START)
  expect(claimOf(w, 'watch/s0/o/r#5')).toBe('s1')
  // Session s2 read the entry before the claim of s1 and wrote its own claim after it: the last write wins.
  w.store.set('watch/s0/o/r#5', { ...OLD, claimBy: 's2', claimAt: T0 + 1000 })
  await w.clock.advance(90_000)
  await w.clock.advance(90_000)
  expect(await list($)).toContain('0 PR(s) watched')
  expect(claimOf(w, 'watch/s0/o/r#5')).toBe('s2')
  expect(w.prompts).toEqual([])
  expect(w.events.some(x => x.event === 'adopted')).toBe(false)
})

test('lease: the repo does not count, the folder does: a session in the folder of the ended session adopts; the phase stays', async ($, on) => {
  const other = { ...OLD, repo: 'x/y', number: 3, url: 'https://github.com/x/y/pull/3', phase: 'handed', tries: 1 }
  const w = world(on, { now: T0, store: { 'watch/s0/x/y#3': other } })
  await $.session.start(START)
  expect(claimOf(w, 'watch/s0/x/y#3')).toBe('s1')
  await w.clock.advance(90_000)
  expect(await list($)).toContain('x/y#3 merged, fix in a follow-up PR (fix try 1 of 40, adopted from an ended session)')
  expect(w.prompts).toEqual([])
})

// ---------- 0.9.0: one owner for each PR, a reason to adopt, no watch of a PR that is not open ----------

/** One run of a check, as `gh pr view` gives it. */
const runOf = (name: string, conclusion: string, startedAt: string) => ({ __typename: 'CheckRun', name, workflowName: name, status: 'COMPLETED', conclusion, startedAt })

test('autoMerge: a cancelled run that a newer run of the same check replaced does not hold the merge', async ($, on) => {
  // The real case: two closure-record runs on one head commit. The concurrency rule of the workflow cancelled the first.
  const w = world(on)
  w.gh.pr = {
    ...GREEN,
    statusCheckRollup: [
      runOf('closure-record', 'CANCELLED', '2026-12-10T22:44:50Z'),
      runOf('closure-record', 'SUCCESS', '2026-12-10T22:44:55Z'),
      runOf('test', 'SUCCESS', '2026-12-10T22:40:00Z'),
    ],
  }
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.toasts).toEqual(['o/r#5 is green: ci-watch merges it (--squash)'])
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('ci-watch: o/r#5 is green and clean, and every auto-merge condition holds')
  expect(w.events.some(x => x.event === 'hold')).toBe(false)
})

/** The watch of another session that is alive. Its lease runs out 10 minutes after T0, because that session polls no more. */
const LIVE = { ...OLD, cwd: '/repo/.worktrees/lane-a', leaseUntil: T0 + 10 * 60_000 }
/** The polls of a PR (not the state lookup of an add). */
const polls = (w: World) => w.gh.calls.filter(c => c[0] === 'gh' && c[1] === 'pr' && c.some(a => a.includes('statusCheckRollup')))

test('lease: a session of the same repo in another folder, with no watch of the PR, does not adopt it', async ($, on) => {
  // The real case: the lane of another ticket adopted the PR of an ended lane, and got its merge, verify and close turns.
  // An entry from before 0.9.0 has no folder: only a session that watches its PR takes it.
  const w = world(on, {
    now: T0,
    store: { 'watch/s0/o/r#5': { ...OLD, cwd: '/repo/.worktrees/lane-a' }, 'watch/s0/o/r#8': { ...OLD, number: 8, cwd: undefined } },
  })
  w.gh.pr = redRun(778)
  await $.session.start(START)
  await w.clock.advance(45 * 60_000)
  expect(claimOf(w, 'watch/s0/o/r#5')).toBeUndefined()
  expect(claimOf(w, 'watch/s0/o/r#8')).toBeUndefined()
  expect(w.store.has('watch/s0/o/r#5')).toBe(true)
  expect(await list($)).toContain('0 PR(s) watched')
  expect(w.prompts).toEqual([])
  expect(w.events).toEqual([])
})

test('lease: an ended watch of a PR that another live session owns is not adopted; it only goes', async ($, on) => {
  // Two owner watches of one PR from before 0.9.0: the session of the one ended, the session of the other is alive.
  const w = world(on, { now: T0, store: { 'watch/s0/o/r#5': OLD, 'watch/s2/o/r#5': { ...LIVE, sessionId: 's2' } } })
  await $.session.start(START)
  await w.clock.advance(3 * 60_000)
  expect(w.store.has('watch/s0/o/r#5')).toBe(false)
  expect(w.store.has('watch/s2/o/r#5')).toBe(true)
  expect(await list($)).toContain('0 PR(s) watched')
  expect(w.events).toEqual([])
})

test('one owner: a PR that another session watches gets no poll and no turn here; when that session ends, the standby takes the watch', async ($, on) => {
  // The real case: two sessions watched one PR, and the same hold, verify and close turns started in the two.
  const w = world(on, { now: T0, store: { 'watch/s0/o/r#5': LIVE } })
  w.gh.pr = redRun(778)
  await $.session.start(START)
  const r = await $.tool.call({ tool: 'mcp__ci-watch__watch', pr: 'o/r#5', auto_merge: true } as unknown as ToolCallArgs)
  expect(String(r.result)).toContain('ci-watch now watches o/r#5 as a standby: another session watches this PR and gets its turns.')
  expect(w.events.at(-1)?.event).toBe('watch-added')
  expect(w.events.at(-1)?.detail).toEqual({ standby: true, owner: 's0' })
  await check($, w)
  await w.clock.advance(5 * 60_000)
  expect(w.prompts).toEqual([])
  expect(w.toasts).toEqual([])
  expect(polls(w).length).toBe(0)
  expect(await list($)).toContain('o/r#5 standby: another session has its turns (auto-merge on)')
  expect(w.statuses.at(-1)).toBe(undefined)
  // A CI wait loop gets the same answer: no second owner.
  const denied = await $.tool.call({ tool: 'Bash', command: 'gh pr checks 5 -R o/r --watch' })
  expect(denied.deny).toContain('ci-watch watches o/r#5 as a standby')

  // The owner session ended: its lease runs out. The standby claims the watch, and one poll later takes it with its state.
  await w.clock.advance(8 * 60_000)
  expect(w.store.get('watch/s0/o/r#5')).toBeUndefined()
  expect(await list($)).toContain('o/r#5 red (fix try 3 of 40, auto-merge on, adopted from an ended session)')
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('This is fix try 3 of 40 for o/r#5.')
  expect(w.events.filter(x => x.event === 'adopted').length).toBe(1)
})

test('one owner: of two live watches of one PR, the one added later makes itself a standby before it polls', async ($, on) => {
  // Two watches of one PR from before 0.9.0, or two adds at the same moment.
  // The two sessions saw the merge: each one waits for the deploy run.
  const of = (sessionId: string, number: number, addedAt: number) => ({
    sessionId,
    repo: 'o/r',
    number,
    url: `https://github.com/o/r/pull/${number}`,
    title: '[SN-12] Fix it',
    addedAt,
    leaseUntil: T0 + 10 * 60_000,
    verdict: 'merged',
    phase: 'deploy',
    sha: 'abc1234def567',
    mergedAt: T0 - 30_000,
  })
  const w = world(on, {
    now: T0,
    store: {
      'watch/s0/o/r#5': of('s0', 5, T0 - 3600_000),
      'watch/s1/o/r#5': of('s1', 5, T0 - 60_000),
      'watch/s0/o/r#6': of('s0', 6, T0 - 60_000),
      'watch/s1/o/r#6': of('s1', 6, T0 - 3600_000),
    },
  })
  w.gh.pr = MERGED
  w.gh.runs = deployRun('completed', 'success')
  await $.session.start(START)
  await check($, w)
  await check($, w)
  // Only the PR that this session owns gets its verify turn.
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('ci-watch: verify o/r#6 on staging.')
  const shown = await list($)
  expect(shown).toContain('o/r#5 standby: another session has its turns')
  expect(shown).toContain('o/r#6 merged, verify turn')
  expect(w.events.map(x => [x.event, x.pr, x.detail])).toEqual([
    ['watch-standby', 5, { owner: 's0' }],
    ['verify-asked', 6, { run: 901, sha: 'abc1234def567' }],
  ])

  // The owner of o/r#5 did its verify and close turns, and its watch is gone. The standby kept no deploy state,
  // so it sees a PR that is already merged, and starts no second verify turn.
  w.store.delete('watch/s0/o/r#5')
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(await list($)).not.toContain('o/r#5')
  expect(w.events.slice(2).map(x => [x.event, x.pr])).toEqual([['watch-owner', 5], ['watch-dropped', 5]])
})

test('one owner: when the owner did the loop and its watch is gone, the standby sees the merged PR for the first time and starts no turn', async ($, on) => {
  // The real case: the verify and close turns of one merged PR started in two sessions.
  const w = world(on, { now: T0, store: { 'watch/s0/o/r#5': LIVE } })
  await $.session.start(START)
  const added = await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  expect(added.text).toBe('ci-watch: now watching o/r#5 as a standby: another session watches this PR and gets its turns.')
  await check($, w)
  // The owner session did the merge, the verify and the close turn, and removed its watch.
  w.store.delete('watch/s0/o/r#5')
  w.gh.pr = MERGED
  w.gh.runs = deployRun('completed', 'success')
  await check($, w)
  await w.clock.advance(40 * 60_000)
  expect(w.prompts).toEqual([])
  expect(w.toasts).toEqual(['o/r#5 is already merged; ci-watch does not watch it'])
  expect(await list($)).toContain('0 PR(s) watched')
  expect(w.events.map(x => x.event)).toEqual(['watch-added', 'watch-owner', 'watch-dropped'])
  expect(w.gh.calls.some(c => c[1] === 'run' && c[2] === 'list')).toBe(false)
})

test('one owner: a standby whose owner removed the watch of an open PR goes on as the owner', async ($, on) => {
  const w = world(on, { now: T0, store: { 'watch/s0/o/r#5': LIVE } })
  w.gh.pr = redRun(778)
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.prompts).toEqual([])
  w.store.delete('watch/s0/o/r#5')
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('This is fix try 1 of 40 for o/r#5.')
  expect(await list($)).toContain('o/r#5 red (fix try 1 of 40)')
})

test('a CI wait command on a branch whose PR is merged or closed adds no watch and names no PR; the command runs', async ($, on) => {
  // The real case: `gh run watch` in a worktree whose branch was the head of a PR that merged two days before.
  // ci-watch added a watch, then started a verify turn for the old deploy run, then a close turn.
  const w = world(on)
  w.gh.pr = MERGED
  w.gh.runs = deployRun('completed', 'success')
  await $.session.start(START)
  const commands = ['gh run watch 48161561231', 'while true; do gh pr checks 5 -R o/r; sleep 30; done', 'sleep 60; gh pr view 5 --json state', 'cd ~/code/r && git push -u origin HEAD']
  for (const command of commands) {
    const ran = await $.tool.call({ tool: 'Bash', command })
    expect(ran.deny).toBeUndefined()
    expect(JSON.stringify(ran)).not.toContain('o/r#5')
  }
  w.gh.pr = { ...GREEN, state: 'CLOSED' }
  expect((await $.tool.call({ tool: 'Bash', command: 'gh run watch 48161561231' })).deny).toBeUndefined()
  await check($, w)
  await w.clock.advance(40 * 60_000)
  expect(await list($)).toContain('0 PR(s) watched')
  expect(w.prompts).toEqual([])
  expect(w.toasts).toEqual([])
  expect(w.events).toEqual([])
})

test('a PR that is merged or closed is not added; a PR that ci-watch sees merged at its first poll gets no deploy watch and no turn', async ($, on) => {
  const w = world(on)
  w.gh.pr = MERGED
  w.gh.runs = deployRun('completed', 'success')
  await $.session.start(START)
  const no = 'ci-watch: o/r#5 is merged; ci-watch watches only an open PR.'
  for (const args of ['add o/r#5', 'add https://github.com/o/r/pull/5', 'add 5', 'auto-merge 5 on']) {
    expect((await $.command.run({ command: 'ci-watch', args, ...RUN })).text).toBe(no)
  }
  const tool = await $.tool.call({ tool: 'mcp__ci-watch__watch', pr: 'o/r#5', auto_merge: true } as unknown as ToolCallArgs)
  expect(String(tool.result)).toBe(no)
  expect(await list($)).toContain('0 PR(s) watched')
  expect(w.events).toEqual([])

  // gh does not say the state at the add (a rate limit): the watch is added, and the first poll sees the merged PR.
  w.gh.rateLimited = true
  const added = await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  expect(added.text).toContain('now watching o/r#5')
  w.gh.rateLimited = false
  await check($, w)
  await w.clock.advance(40 * 60_000)
  expect(w.prompts).toEqual([])
  expect(w.toasts).toEqual(['o/r#5 is already merged; ci-watch does not watch it'])
  expect(await list($)).toContain('0 PR(s) watched')
  expect(w.events.map(x => [x.event, x.detail])).toEqual([['watch-added', {}], ['watch-dropped', { state: 'merged' }]])
  expect(w.gh.calls.some(c => c[1] === 'run' && c[2] === 'list')).toBe(false)
})

test('flakyChecks: only known flaky checks red: one rerun for each head commit, no turn, no fix try', { options: { flakyChecks: 'o/r: te*; x/y: lint' } }, async ($, on) => {
  const w = world(on)
  const flakyRed = (job: number, sha: string) => ({
    ...RED,
    headRefOid: sha,
    statusCheckRollup: [
      { __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'FAILURE', detailsUrl: `https://github.com/o/r/actions/runs/777/job/${job}` },
      { __typename: 'CheckRun', name: 'lint', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ],
  })
  const reruns = () => w.gh.calls.filter(c => c[1] === 'run' && c[2] === 'rerun')
  w.gh.pr = flakyRed(1, 'aaa1111')
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.prompts).toEqual([])
  expect(reruns()).toEqual([['gh', 'run', 'rerun', '777', '--failed', '-R', 'o/r']])
  expect(w.toasts.at(-1)).toContain('o/r#5: known flaky checks red (test); ci-watch runs them again')
  expect(await list($)).toContain('o/r#5 red (flaky checks run again on aaa1111)')
  expect(await list($)).toContain('known flaky checks (option flakyChecks): o/r: te*; x/y: lint.')
  expect(w.events.at(-1)?.event).toBe('flaky-rerun')

  // The same state: nothing new.
  await check($, w)
  expect(reruns().length).toBe(1)

  // The rerun is red again on the same commit (a new job, even with no pending poll between): the normal fix try.
  w.gh.pr = flakyRed(2, 'aaa1111')
  await check($, w)
  expect(reruns().length).toBe(1)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('This is fix try 1 of 40 for o/r#5.')

  // A new head commit: one rerun again.
  w.gh.pr = flakyRed(3, 'bbb2222')
  await check($, w)
  expect(reruns().length).toBe(2)
  expect(w.prompts.length).toBe(1)
})

test('flakyChecks: a red check that is not on the list goes the normal way', { options: { flakyChecks: 'o/r: e2e' } }, async ($, on) => {
  const w = world(on)
  w.gh.pr = { ...redRun(777), headRefOid: 'aaa1111' }
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.gh.calls.some(c => c[2] === 'rerun')).toBe(false)
  expect(w.prompts[0]).toContain('fix try 1 of 40')
})

test('turns: a prompt that another mod drops is no turn: the count goes back, one event, and the event waits', async ($, on) => {
  const w = world(on)
  w.drop = 'daily cap reached: 1000 of 1000 automatic turns today'
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  await check($, w)
  expect(w.prompts).toEqual([])
  expect(await list($)).toContain('loop on: 0 of 1000 automatic turns today')
  const dropped = w.events.filter(x => x.event === 'prompt-dropped')
  expect(dropped.length).toBe(1)
  expect(dropped[0]?.detail).toEqual({ reason: 'daily cap reached: 1000 of 1000 automatic turns today' })

  w.drop = undefined
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('fix try 1 of 40')
  expect(await list($)).toContain('1 of 1000 automatic turns today')
  expect(w.events.at(-1)?.event).toBe('fix-try-started')
})

test('decisions: ci-watch writes the records with decisions.sh and tells the model the id', async ($, on) => {
  const w = world(on)
  w.script = true
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  // 40 fix turns, then the last turn with the record.
  for (let i = 0; i <= 40; i++) {
    w.gh.pr = redRun(700 + i)
    await check($, w)
  }
  expect(w.prompts.length).toBe(41)
  const last = w.prompts[40] ?? ''
  expect(last).toContain('ci-watch wrote the decision record ci-watch-o-r-5-fix-tries with ~/.claude/decisions.sh')
  expect(last).toContain('Mark the ticket needs-you.')
  expect(last).not.toContain('{"id"')
  const args = w.decisions[0] ?? []
  expect(args.filter(a => a.startsWith('--'))).toEqual(['--id', '--question', '--option', '--option', '--default', '--deadline', '--repo', '--pr', '--src'])
  expect(args.slice(0, 2)).toEqual(['--id', 'ci-watch-o-r-5-fix-tries'])
  // The PR and the writer go to the event of the script, not into the record.
  expect(args.slice(-6)).toEqual(['--repo', 'o/r', '--pr', '5', '--src', 'ci-watch'])
  expect(w.events.at(-1)?.event).toBe('hold')

  // The merge turn names the command for a refusal that ci-watch does not see; a refusal it sees, it writes itself.
  w.gh.pr = { ...GREEN, title: '[SN-12] Fix it' }
  await $.command.run({ command: 'ci-watch', args: 'remove 5', ...RUN })
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  const merge = w.prompts[41] ?? ''
  expect(merge).toContain("If no ci-watch note says so, write the decision record with `bash ~/.claude/decisions.sh add --id 'ci-watch-o-r-5-merge-refused' --ticket 'SN-12'")
  expect(merge).toContain("--repo 'o/r' --pr '5' --src 'ci-watch'`")
  expect(w.decisions.length).toBe(1)
  w.bash = { deny: 'a deny rule' }
  const ran = await $.tool.call({ tool: 'Bash', command: 'gh pr merge 5 -R o/r --squash' })
  expect(ran.deny).toContain('ci-watch wrote the decision record ci-watch-o-r-5-merge-refused')
  expect(w.decisions.at(-1)?.slice(0, 4)).toEqual(['--id', 'ci-watch-o-r-5-merge-refused', '--ticket', 'SN-12'])
  expect(w.decisions.at(-1)?.slice(-6)).toEqual(['--repo', 'o/r', '--pr', '5', '--src', 'ci-watch'])
})

test('decisions: the daily cap writes one record with decisions.sh; the kill switch writes none', async ($, on) => {
  const now = new Date(2026, 10, 25, 12, 0).getTime()
  const w = world(on, { now, store: { 'loop/day': { day: dayOf(now), count: 1000 } } })
  w.script = true
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  w.gh.pr = CONFLICT
  await check($, w)
  expect(w.prompts).toEqual([])
  expect(w.decisions.map(a => a[1])).toEqual([`ci-watch-cap-${dayOf(now)}`])
  expect(w.decisions[0]?.slice(-2)).toEqual(['--src', 'ci-watch'])
  expect(w.events.filter(x => x.event === 'cap-reached').length).toBe(1)
  expect(await list($)).toContain(`decision: ci-watch-cap-${dayOf(now)} (in ~/.claude/decisions.sh list)`)

  await $.command.run({ command: 'ci-watch', args: 'reset-cap', ...RUN })
  w.off = true
  w.gh.pr = redRun(900)
  await check($, w)
  expect(w.prompts).toEqual([])
  expect(w.decisions.length).toBe(1)
})

test('events: a failed event write never stops the hook', async ($, on) => {
  const w = world(on)
  w.eventsFail = true
  await $.session.start(START)
  await $.command.run({ command: 'ci-watch', args: 'add o/r#5', ...RUN })
  await check($, w)
  expect(w.prompts.length).toBe(1)
  expect(w.prompts[0]).toContain('fix try 1 of 40')
  expect(w.events).toEqual([])
})
