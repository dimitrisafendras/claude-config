import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const PANE = {
  plugin: 'status-pane',
  component: 'Pane',
  requestId: 'status-pane',
  props: {
    title: 'Status',
    isFocused: false,
    bodyColumns: 100,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const FILES: Record<string, string> = {
  'ops-board.txt': 'agents 0 · PR 2 red',
  'ci-watch.txt': 'ci 1 pending',
  'connect-doctor.txt': '  ',
}

function world(on: On) {
  const clock = mock.clock(on, { now: 1000 })
  mock.env(on, { HOME: '/home/me' })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('fs.exists', () => ({ value: true }))
  on('fs.list', () => ({ value: Object.keys(FILES).map(name => ({ name, kind: 'file' as const })) }) as never)
  on('fs.read', (_, e) => ({ value: FILES[e.path.split('\\').join('/').split('/').pop() ?? ''] ?? '' }) as never)
  return { clock }
}

test('the pane lists the line of each mod, in name order, and skips an empty line', async ($, on) => {
  const { clock } = world(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(3500)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'ci-watch' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'ci 1 pending' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /agents 0 · PR 2 red/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'connect-doctor' })).toBeUndefined()
  await ui.unmount()
})
