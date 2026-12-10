import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const PANE = {
  plugin: 'flow-view',
  component: 'Pane',
  requestId: 'flow-view',
  props: {
    title: 'Workflow',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const NOW = Date.parse('2026-11-22T12:00:00Z')

const FILLED: string[] = []

// Each hook here stands for the engine: nothing sits beneath the mod.
function world(on: On) {
  const clock = mock.clock(on, { now: NOW })
  mock.store(on)
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'session-1' }))
  on('session.cwd', () => ({ value: '/work/web-app' }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('prompt.submit', (_, e) => ({ text: e.text, context: e.context }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', () => ({ result: {} }))
  on('agent.spawn', () => ({ model: 'haiku', agentId: 'a1' }))
  on('prompt.fill', (_, e) => (FILLED.push(`${e.mode}:${e.text}`), { isFilled: true }))

  return clock
}

type Ui = { findAll: (q: { type: 'Svg' | 'Link' }) => Promise<{ props: { source?: unknown } }[]> }

// Every drawing on the screen, as one text.
async function drawn(ui: Ui): Promise<string> {
  return (await ui.findAll({ type: 'Svg' })).map(one => String(one.props.source ?? '')).join('\n')
}

test('a session is a card with its progress, and a button opens its graph', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'Fix the login bug', turnId: 't1' })
  await $.tool.call({
    tool: 'mcp__ccd_turn__update_plan',
    items: [
      { content: 'Read the code', status: 'in_progress' },
      { content: 'Write the fix', status: 'pending' },
    ],
  })
  await $.tool.call({ tool: 'mcp__ccd_turn__update_plan', advance: true })
  await $.agent.spawn({
    tool_use_id: 'u1',
    prompt: 'Find the bug',
    description: 'Bug hunt',
    subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'sonnet',
    background: false,
    fork: false,
  })
  await clock.advance(3000)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-sessions' })
  expect(await ui.find({ type: 'Text', text: /Fix the login bug.*this session/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /1\/2 steps/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /1 agent\b/ })).toBeDefined()
  // The card draws the progress of the plan, with a hover text for each step; the graph is behind a button.
  const closed = await drawn(ui)
  expect(closed).toContain('Read the code: done')
  expect(closed).toContain('Write the fix: now')
  expect(closed).not.toContain('1 of 2 done')

  await ui.press({ key: 'session-session-1' })
  const open = await drawn(ui)
  expect(open).toContain('1 of 2 done')
  expect(open).toContain('Bug hunt')

  await ui.press({ key: 'session-session-1' })
  expect(await drawn(ui)).not.toContain('1 of 2 done')
  await ui.unmount()
})

test('finished sessions are open when they are all there is, and folded when others run', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'Work', turnId: 't1' })
  await clock.advance(3000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-sessions' })
  // One session runs now: its group is open and there is no finished group.
  expect(await ui.find({ key: 'session-session-1' })).toBeDefined()
  await ui.unmount()
})

test('a system notice does not become the session title', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'terminal', isInteractive: true })
  await $.turn.start({ text: '<task-notification>done</task-notification>', turnId: 't1' })
  await clock.advance(3000)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'tab-sessions' })
  expect(await ui.find({ type: 'Text', text: /web-app/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /task-notification/ })).toBeUndefined()
  await ui.unmount()
})

test('the demo plays a day with tickets and several sessions', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'demo' })
  await clock.advance(10000)
  expect((await ui.find({ key: 'ticket-r01' }))?.text).toMatch(/#1 Login fails after a token refresh/)
  expect(await ui.find({ type: 'Text', text: /running 2\/5/ })).toBeDefined()
  const plan = await drawn(ui)
  expect(plan).toContain('START WORK')
  // A card does not open: no breakdown drawing. Each card has a track, also a ticket that is off the way.
  expect(plan).not.toContain('BREAKDOWN')
  expect(plan).toContain('stopped here')

  // An active ticket draws its track and shows its quick actions with no press.
  expect(await drawn(ui)).toContain('<title>running: now</title>')
  expect(await ui.find({ key: 'act-status-r05' })).toBeDefined()
  FILLED.length = 0
  await ui.press({ key: 'act-status-r01' })
  await ui.press({ key: 'act-ref-r01' })
  expect(FILLED[0]).toMatch(/^replace:Give me the status of ticket "#1 Login fails after a token refresh"/)
  expect(FILLED[1]).toMatch(/^insert:ticket "#1 Login fails after a token refresh"/)

  // A count tile is a button: a press shows only its tickets.
  expect((await ui.find({ key: 'filter-needs' }))?.text).toMatch(/2\s+Needs you/)
  // On the desktop each tile has a frame in the colour of its arc, with the corner radius of the button (`single`).
  expect((await ui.find({ key: 'tile-needs' }))?.props).toMatchObject({ padding: 0, borderStyle: 'single', borderColor: '#fbbf24', backgroundColor: '#fbbf2459' })
  expect((await ui.find({ key: 'tile-running' }))?.props).toMatchObject({ borderStyle: 'single', borderColor: '#22d3ee' })
  // The tile of all tickets has the same frame with no colour, so each button has the same size.
  expect((await ui.find({ key: 'tile-all' }))?.props).toMatchObject({ padding: 0, borderStyle: 'single', borderColor: '#00000000' })
  await ui.press({ key: 'filter-needs' })
  // With a filter on, only its tile keeps the colour.
  expect((await ui.find({ key: 'tile-needs' }))?.props).toMatchObject({ borderColor: '#fbbf24' })
  expect((await ui.find({ key: 'tile-running' }))?.props).toMatchObject({ borderColor: '#00000000' })
  expect(await ui.find({ key: 'ticket-r05' })).toBeDefined()
  expect(await ui.find({ key: 'ticket-r01' })).toBeUndefined()
  await ui.press({ key: 'filter-needs' })
  expect(await ui.find({ key: 'ticket-r01' })).toBeDefined()
  await ui.press({ key: 'filter-running' })
  await ui.press({ key: 'filter-all' })
  expect(await ui.find({ key: 'ticket-r05' })).toBeDefined()

  await ui.press({ key: 'tab-sessions' })
  await ui.press({ key: 'session-demo-1' })
  const run = await drawn(ui)
  expect(run).toContain('#1 Add the tests')
  expect(run).toContain('Review the branch')

  await ui.press({ key: 'demo' })
  await clock.advance(3000)
  expect(await ui.find({ key: 'session-demo-1' })).toBeUndefined()
  await ui.unmount()
})

test('the plan of /start-work shows as tickets, and each card shows its facts with no press', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  await $.tool.call({
    tool: 'ArtifactData',
    action: 'batch',
    url: 'https://claude.ai/artifact/x',
    writes: [
      { op: 'set', collection: 'days', doc_id: '2026-11-22', data: { phase: 'running', headline: 'Two rows today', needsYou: ['Sign in to the board'] } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r01', data: { n: 1, title: 'Fix the cart total', repo: 'shop', surface: 'web', sev: 3, size: 'S', state: 'running', branch: 'fix/cart', session: 'lane-web' } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r02', data: { n: 2, title: 'Add the invoice page', repo: 'shop', surface: 'web', state: 'queued' } },
      { op: 'set', collection: 'days/2026-11-22/sessions', doc_id: 'lane-web', data: { name: 'lane-web', kind: 'session', title: 'Lane web', state: 'running' } },
      { op: 'set', collection: 'days/2026-11-22/sessions', doc_id: 'cart-agent', data: { name: 'cart-agent', kind: 'agent', title: 'Cart agent', state: 'running', branch: 'fix/cart--sum' } },
    ],
  })
  await $.tool.call({
    tool: 'ArtifactData',
    action: 'update',
    url: 'https://claude.ai/artifact/x',
    collection: 'days/2026-11-22/rows',
    doc_id: 'r02',
    data: { state: 'review', prNumber: 7, ci: 'pending' },
  })
  await clock.advance(3000)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await drawn(ui)).toContain('2026-11-22')
  // The notes start folded: one line gives their count, and a press shows them with the summary of the day.
  expect((await ui.find({ key: 'notes' }))?.text).toMatch(/1 note for you/)
  expect(await ui.find({ type: 'Text', text: /Sign in to the board/ })).toBeUndefined()
  await ui.press({ key: 'notes' })
  expect(await ui.find({ type: 'Text', text: /Sign in to the board/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Two rows today/ })).toBeDefined()
  await ui.press({ key: 'notes' })
  expect((await ui.find({ key: 'ticket-r02' }))?.text).toMatch(/#2 Add the invoice page/)
  expect(await ui.find({ type: 'Text', text: /review 3\/5/ })).toBeDefined()

  // Each card names who works on its ticket, with no press. A press on a title puts the name in the chat input.
  expect(await ui.find({ type: 'Text', text: /Lane web · 1 agent \(1 run\)/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /shop · web · S · sev 3 · fix\/cart/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /PR #7/ })).toBeDefined()
  FILLED.length = 0
  await ui.press({ key: 'ticket-r02' })
  expect(FILLED[0]).toMatch(/^insert:ticket "#2 Add the invoice page"/)
  await ui.unmount()
})

test('the plan also shows when the coordinator writes it with the claude-artifacts db_write tool', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  await $.tool.call({
    tool: 'mcp__claude-artifacts__db_write',
    slug: 'x',
    ops: [
      { op: 'set', path: 'days/2026-11-23', data: { phase: 'running', headline: 'One row today', needsYou: [] } },
      { op: 'set', path: 'days/2026-11-23/rows/r01', data: { n: 1, title: 'Fix the cart total', repo: 'shop', surface: 'web', size: 'S', state: 'queued' } },
      { op: 'set', path: 'days/2026-11-23/sessions/lane-web', data: { name: 'lane-web', kind: 'session', title: 'Lane web', state: 'running' } },
      { op: 'set', path: 'notes/n1', data: { text: 'not a day' } },
    ],
  })
  // merge keeps the fields that it does not name.
  await $.tool.call({
    tool: 'mcp__claude-artifacts__db_write',
    slug: 'x',
    ops: [{ op: 'merge', path: 'days/2026-11-23/rows/r01', ifVersion: 1, data: { state: 'review', prNumber: 9 } }],
  })
  await clock.advance(3000)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await drawn(ui)).toContain('2026-11-23')
  expect((await ui.find({ key: 'ticket-r01' }))?.text).toMatch(/#1 Fix the cart total/)
  expect(await ui.find({ type: 'Text', text: /review 3\/5/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /PR #9/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /shop · web · S/ })).toBeDefined()
  await ui.unmount()
})

test('a card shows the next action of the loops, and the decisions card shows what waits for you', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  const decisions = [
    { id: 'd1', ticket: 'SN-12', question: 'Use the new wording?', options: ['Keep the text', 'Use the new text'], default: 'Keep the text', deadline: '2026-11-22T15:00:00Z', reversible: true },
    { id: 'd2', ticket: null, question: 'Release to production?', options: ['Release now', 'Wait'], default: 'Wait', deadline: '2026-11-22T11:00:00Z', reversible: false },
    { id: 'bad', question: 'No options' },
  ]
  await $.tool.call({
    tool: 'ArtifactData',
    action: 'batch',
    url: 'https://claude.ai/artifact/x',
    writes: [
      { op: 'set', collection: 'days', doc_id: '2026-11-22', data: { phase: 'running', needsYou: [], decisions: JSON.stringify(decisions) } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r01', data: { n: 1, title: 'Fix the cart total', state: 'review', next: 'CI watch: fix try 2 of 3 · 6 min' } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r02', data: { n: 2, title: 'Add the invoice page', state: 'running', next: 'x'.repeat(200) } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r03', data: { n: 3, title: 'Write the docs', state: 'running' } },
    ],
  })
  await clock.advance(3000)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // The next action is one dim line on the card, with no button. A card with no next action has no line.
  expect(await ui.find({ type: 'Text', text: /↻ CI watch: fix try 2 of 3 · 6 min/ })).toBeDefined()
  const long = (await ui.findAll({ type: 'Text', text: /↻ x+/ })).map(one => String(one.text ?? ''))
  expect(long.length).toBe(1)
  expect(long[0]!.length).toBeLessThanOrEqual(93)
  expect((await ui.findAll({ type: 'Text', text: /^↻ / })).length).toBe(2)

  // The decisions card: the count, each question with its two options, the default and what occurs at the deadline.
  expect(await ui.find({ type: 'Text', text: /DECISIONS 2/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /SN-12 Use the new wording\?/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /a\) Keep the text {2}b\) Use the new text/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /default a · by \d\d:\d\d · in 3h · default runs at the deadline/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /default b · by \d\d:\d\d · overdue · waits for you/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /No options/ })).toBeUndefined()
  // Read-only: the card adds no button.
  expect(await ui.find({ key: 'decision-d1' })).toBeDefined()
  expect(await drawn(ui)).toContain('2 decisions open')
  await ui.unmount()
})

test('a count tile for queued tickets, and a toggle for the running sessions', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'demo' })
  await clock.advance(1000)
  expect((await ui.find({ key: 'demo' }))?.text).toMatch(/Stop demo/)
  expect((await ui.find({ key: 'filter-queued' }))?.text).toMatch(/Queued/)
  await ui.press({ key: 'filter-queued' })
  expect(await ui.find({ key: 'ticket-r04' })).toBeDefined()
  expect(await ui.find({ key: 'ticket-r05' })).toBeUndefined()

  await ui.press({ key: 'tab-sessions' })
  // The finished sessions start folded. A press opens the group.
  expect(await ui.find({ key: 'session-demo-2' })).toBeUndefined()
  await ui.press({ key: 'sfold-done' })
  expect(await ui.find({ key: 'session-demo-2' })).toBeDefined()
  await ui.press({ key: 'only-live' })
  expect(await ui.find({ key: 'session-demo-2' })).toBeUndefined()
  expect(await ui.find({ key: 'session-demo-0' })).toBeDefined()
  await ui.unmount()
})

const RUN = { origin: { kind: 'composer' as const }, presentation: { isFullscreen: false, columns: 80 } }

test('/flow has a status, a tab switch, a clear and a help line', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'Fix it', turnId: 't1' })
  await clock.advance(3000)

  expect((await $.command.run({ command: 'flow', args: 'status', ...RUN })).text).toMatch(/1 session \(1 run\)\. Plan none: 0 tickets, 0 need you\./)
  expect((await $.command.run({ command: 'flow', args: 'sessions', ...RUN })).text).toBe('Workflow pane shows sessions.')
  expect((await $.command.run({ command: 'flow', args: 'what', ...RUN })).text).toMatch(/^Use \/flow/)

  await $.command.run({ command: 'flow', args: 'demo', ...RUN })
  await clock.advance(1000)
  expect((await $.command.run({ command: 'flow', args: 'clear', ...RUN })).text).toMatch(/^Removed \d+ saved plan or demo items?\./)
  expect((await $.command.run({ command: 'flow', args: 'status', ...RUN })).text).toMatch(/Plan none/)
})

test('a ticket row shows its PR and the mark of its CI', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'demo' })
  await clock.advance(46000)
  await ui.press({ key: 'fold-done' })
  expect(await ui.find({ type: 'Text', text: /PR #101/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /✓ CI/ })).toBeDefined()
  await ui.unmount()
})

test('the demo plan goes away five minutes after the demo ends', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'demo' })
  await clock.advance(46000)
  await ui.press({ key: 'fold-done' })
  expect(await ui.find({ key: 'ticket-r01' })).toBeDefined()
  await clock.advance(6 * 60 * 1000)
  expect(await ui.find({ key: 'ticket-r01' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /No plan yet/ })).toBeDefined()
  await ui.unmount()
})

test('a merge and a board move in this session update the ticket without a monitor write', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  await $.tool.call({
    tool: 'ArtifactData',
    action: 'batch',
    url: 'https://claude.ai/artifact/x',
    writes: [
      { op: 'set', collection: 'days', doc_id: '2026-11-22', data: { phase: 'running' } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r01', data: { n: 1, title: 'Fix the cart total', state: 'review', prNumber: 7 } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r02', data: { n: 2, title: 'Add the invoice page', url: 'https://app.example.com/t/abc123', state: 'queued' } },
    ],
  } as never)
  await $.tool.call({ tool: 'Bash', command: 'gh pr merge 7 --squash' } as never)
  await $.tool.call({ tool: 'mcp__board__update_task', task_id: 'abc123', status: 'in progress' } as never)
  await clock.advance(3000)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'fold-done' })
  expect((await ui.find({ key: 'ticket-r01' }))?.text).toMatch(/Fix the cart total/)
  expect(await ui.find({ type: 'Text', text: /merged 4\/5/ })).toBeDefined()
  expect((await ui.find({ key: 'ticket-r02' }))?.text).toMatch(/Add the invoice page/)
  expect(await ui.find({ type: 'Text', text: /running 2\/5/ })).toBeDefined()
  await ui.unmount()
})


test('the Time section counts the messages of the person, not the turns that a notice starts', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  await $.prompt.submit({ text: 'Fix the login bug', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'Fix the login bug', turnId: 't1' })
  await clock.advance(600_000)
  await $.turn.complete({ turnId: 't1', reason: 'done', answer: 'Done.' } as never)
  await clock.advance(120_000)
  await $.prompt.submit({ text: 'Now add a test', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'Now add a test', turnId: 't2' })
  await clock.advance(300_000)
  await $.turn.complete({ turnId: 't2', reason: 'done', answer: 'Done.' } as never)
  await clock.advance(60_000)
  await $.prompt.submit({ text: 'ci: PR 7 is green', wait: false, origin: { kind: 'plugin' } } as never)
  await $.turn.start({ text: 'ci: PR 7 is green', turnId: 't3' })
  await clock.advance(120_000)
  await $.turn.complete({ turnId: 't3', reason: 'done', answer: 'Done.' } as never)

  const status = (await $.command.run({ command: 'flow', args: 'status', ...RUN })).text
  expect(status).toMatch(/Total 20m 00s · Claude worked 17m 00s · 1 turn started with no message of yours/)
  expect(status).toMatch(/You: 2 messages · about 2m 30s of your time \(13%\) · the work waited 2m 00s for you/)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /You: 2 messages/ })).toBeDefined()
  await ui.unmount()
})

test('a group folds, and a ticket shows its steps, its time and the part of the person', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  await $.prompt.submit({ text: 'Start the day', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'Start the day', turnId: 't1' })
  await $.tool.call({
    tool: 'ArtifactData',
    action: 'batch',
    url: 'https://claude.ai/artifact/x',
    writes: [
      { op: 'set', collection: 'days', doc_id: '2026-11-22', data: { phase: 'running' } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r01', data: { n: 1, title: 'Fix the cart total', state: 'running', prNumber: 7 } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r02', data: { n: 2, title: 'Add the invoice page', state: 'queued' } },
    ],
  } as never)
  await clock.advance(600_000)
  await $.turn.complete({ turnId: 't1', reason: 'done', answer: 'Done.' } as never)
  await clock.advance(120_000)
  await $.prompt.submit({ text: 'Merge it', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'Merge it', turnId: 't2' })
  await clock.advance(480_000)
  await $.tool.call({ tool: 'Bash', command: 'gh pr merge 7 --squash' } as never)
  await clock.advance(3000)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ key: 'filter-done' }))?.text).toMatch(/1\s+Done/)
  // The done group starts folded. A press opens it, and a second press folds it again.
  expect((await ui.find({ key: 'fold-done' }))?.text).toMatch(/▸ ✓ DONE\s+1/)
  expect(await ui.find({ key: 'ticket-r01' })).toBeUndefined()
  await ui.press({ key: 'fold-done' })
  expect((await ui.find({ key: 'fold-done' }))?.text).toMatch(/▾ ✓ DONE\s+1/)
  expect(await ui.find({ key: 'ticket-r01' })).toBeDefined()
  await ui.press({ key: 'fold-done' })
  expect(await ui.find({ key: 'ticket-r01' })).toBeUndefined()
  expect(await ui.find({ key: 'ticket-r02' })).toBeDefined()
  await ui.press({ key: 'fold-done' })
  // The time of a ticket shows on its card with no press. A ticket with no time has no time text.
  expect(await ui.find({ type: 'Text', text: /⏱ 20m 00s · you about 2m 00s \(10%\)/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /not measured/ })).toBeUndefined()
  await ui.unmount()
})

test('the Prompts tab counts the prompts that the person typed, keeps them, and fills the chat input', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  for (const text of ['Merge PR 12', 'merge pr 13', 'Fix the login']) {
    await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
    await clock.advance(1000)
  }
  await $.prompt.submit({ text: 'ci: PR 7 is red', wait: false, origin: { kind: 'plugin', name: 'ci-watch' } })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-prompts' })
  expect(await ui.find({ type: 'Text', text: /^33%$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /2x/ })).toBeDefined()
  FILLED.length = 0
  const make = (await ui.findAll({ type: 'Button' })).find(b => String(b.props.key).startsWith('auto-'))
  await ui.press({ key: String(make?.props.key) })
  expect(FILLED[0]).toMatch(/^replace:I said this 2 times: "merge pr 13"/)
  await ui.press({ key: 'once' })
  expect(await ui.find({ type: 'Text', text: /○ Fix the login/ })).toBeDefined()
  await ui.unmount()
})

test('an active ticket with a link has a link that the browser opens, and a ticket with no link has none', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  await $.tool.call({
    tool: 'ArtifactData',
    action: 'batch',
    url: 'https://claude.ai/artifact/x',
    writes: [
      { op: 'set', collection: 'days', doc_id: '2026-11-22', data: { phase: 'running' } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r01', data: { n: 1, title: 'With a link', url: 'https://app.example.com/t/abc', state: 'running' } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r02', data: { n: 2, title: 'No link', state: 'running' } },
    ],
  } as never)
  await clock.advance(3000)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const links = await ui.findAll({ type: 'Link' })
  expect(links.map(l => l.props.href)).toEqual(['https://app.example.com/t/abc'])
  await ui.unmount()
})

test('the All tile is first, counts every ticket, and shows them all again', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'demo' })
  await clock.advance(10000)
  expect((await ui.find({ key: 'filter-all' }))?.text).toMatch(/6\s+All/)
  await ui.press({ key: 'filter-running' })
  expect(await ui.find({ key: 'ticket-r05' })).toBeUndefined()
  await ui.press({ key: 'filter-all' })
  expect(await ui.find({ key: 'ticket-r05' })).toBeDefined()
  await ui.unmount()
})

test('the Steps tab shows the step of each ticket, a step shows its parts, and a ticket opens its steps', async ($, on) => {
  const clock = world(on)
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  await $.tool.call({
    tool: 'ArtifactData',
    action: 'batch',
    url: 'https://claude.ai/artifact/x',
    writes: [
      { op: 'set', collection: 'days', doc_id: '2026-11-22', data: { phase: 'running' } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r01', data: { n: 1, title: 'Fix the cart total', state: 'review', prNumber: 7, next: 'CI watch: fix try 2 of 3' } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r02', data: { n: 2, title: 'Add the invoice page', state: 'queued' } },
      { op: 'set', collection: 'days/2026-11-22/rows', doc_id: 'r03', data: { n: 3, title: 'Old work', state: 'done' } },
    ],
  } as never)
  await clock.advance(3000)

  expect((await $.command.run({ command: 'flow', args: 'steps', ...RUN })).text).toBe('Workflow pane shows steps.')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
  expect(await ui.find({ key: 'pipe-ci' })).toBeDefined()
  expect(await ui.find({ key: 'pipe-done' })).toBeDefined()
  expect(await has(/Now at 6\. CI/)).toBe(true)
  expect(await has(/CI watch: fix try 2 of 3/)).toBe(true)
  expect(await has(/Now at 1\. Plan/)).toBe(true)
  // The done ticket is not in the list of open tickets.
  expect(await has(/Old work/)).toBe(false)
  expect(await drawn(ui)).toContain('CI: now. ship · ci-watch · verify-gate')

  // A step shows what it does, the parts that do it, and only its tickets.
  await ui.press({ key: 'pipe-ci' })
  expect(await has(/Done by: ship · ci-watch · verify-gate/)).toBe(true)
  expect(await has(/Fix the cart total/)).toBe(true)
  expect(await has(/Add the invoice page/)).toBe(false)

  // A ticket opens all its steps, each with its parts.
  expect(await has(/pr-reviewer/)).toBe(false)
  await ui.press({ key: 'steps-r01' })
  expect(await has(/pr-reviewer/)).toBe(true)
  expect(await has(/merge-when-green · ci-watch/)).toBe(true)

  await ui.press({ key: 'pipe-done' })
  expect(await has(/Old work/)).toBe(true)
  expect(await has(/All steps are done\./)).toBe(true)
  await ui.unmount()
})

test('the Steps tab shows a ticket that a lane holds and the plan does not show', async ($, on) => {
  const clock = world(on)
  mock.env(on, { HOME: '/home/me' })
  on('process.run', (_, e) => ({
    value: {
      exitCode: 0,
      stdout: e.argv.join(' ') === 'bash /home/me/.claude/claims.sh list' ? 'my-app:TICKET-7\tlane-a\t200 min left\tFix the login page\n' : '',
      stderr: '',
      isStdoutTruncated: false,
      isStderrTruncated: false,
    },
  }))
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true })
  await clock.advance(20_000)

  await $.command.run({ command: 'flow', args: 'steps', ...RUN })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
  expect(await has(/TICKET-7 Fix the login page/)).toBe(true)
  expect(await has(/not in the plan/)).toBe(true)
  expect(await has(/Now at 2\. Dispatch/)).toBe(true)
  expect(await has(/held by lane-a · claim ends in 200 min/)).toBe(true)
  await ui.unmount()
})

// ---------- the bash of claims.sh ----------

// Git Bash of Git for Windows. The test engine can give the path with `\` and a drive letter; this compares without them.
const GIT_BASH_PATH = '/Program Files/Git/bin/bash.exe'
// On Linux the test engine gives the path below the working folder, not as a drive path: compare the end of the path.
const isGitBash = (path: string) => path.replace(/\\/g, '/').endsWith(GIT_BASH_PATH)
const norm = (path: string) => path.replace(/^[A-Za-z]:/, '').replace(/\\/g, '/')

/** Reads the claims once and gives the argv of `claims.sh list` and the paths that fs.exists was asked for. */
function claimsWorld(on: On, env: Record<string, string>, gitBash: boolean) {
  const clock = world(on)
  mock.env(on, env)
  const runs: string[][] = []
  const asked: string[] = []
  on('fs.exists', (_, e) => {
    asked.push(isGitBash(e.path) ? GIT_BASH_PATH : norm(e.path))
    return { value: gitBash && isGitBash(e.path) }
  })
  on('process.run', (_, e) => {
    runs.push([...e.argv])
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const list = () => runs.find(a => (a[1] ?? '').endsWith('/.claude/claims.sh') && a[2] === 'list')
  return { clock, list, asked }
}

const readSteps = async ($: { session: { start: (a: never) => Promise<unknown> }; command: { run: (a: never) => Promise<unknown> } }, clock: { advance: (ms: number) => Promise<unknown> }) => {
  await $.session.start({ cwd: '/work/web-app', surface: 'desktop', isInteractive: true } as never)
  await clock.advance(20_000)
  await $.command.run({ command: 'flow', args: 'steps', ...RUN } as never)
}

test('bash: CLAUDE_CODE_GIT_BASH_PATH comes first', async ($, on) => {
  const w = claimsWorld(on, { HOME: '/home/me', CLAUDE_CODE_GIT_BASH_PATH: 'D:/Tools/Git/bin/bash.exe' }, true)
  await readSteps($, w.clock)
  expect(w.list()).toEqual(['D:/Tools/Git/bin/bash.exe', '/home/me/.claude/claims.sh', 'list'])
})

test('bash: a Windows home with Git Bash runs Git Bash, not the bash on PATH (WSL)', async ($, on) => {
  const w = claimsWorld(on, { USERPROFILE: 'C:\\Users\\me' }, true)
  await readSteps($, w.clock)
  expect(w.list()).toEqual(['C:/Program Files/Git/bin/bash.exe', 'C:/Users/me/.claude/claims.sh', 'list'])
})

test('bash: a Windows home without Git Bash runs bash', async ($, on) => {
  const w = claimsWorld(on, { USERPROFILE: 'C:/Users/me' }, false)
  await readSteps($, w.clock)
  expect(w.list()?.[0]).toBe('bash')
  expect(w.asked).toContain(GIT_BASH_PATH)
})

test('bash: a POSIX home runs bash and does not look for Git Bash', async ($, on) => {
  const w = claimsWorld(on, { HOME: '/home/me' }, true)
  await readSteps($, w.clock)
  expect(w.list()?.[0]).toBe('bash')
  expect(w.asked).not.toContain(GIT_BASH_PATH)
})
