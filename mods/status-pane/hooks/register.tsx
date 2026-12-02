import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { StatusLine } from '../types'

// ops-board, connect-doctor and ci-watch write their line to
// ~/.claude/status-lines/<mod>.txt instead of under the prompt. This pane reads
// those files. automodel is not here: its line stays under the prompt.

type $T = EngineInterface

const PANE = 'status-pane'
const TITLE = 'Status'
const EVERY_MS = 3000

const lines = atom({ plugin: 'status-pane', key: 'lines' } as const, [] as StatusLine[], { shape: 'lines-1' })

async function dirOf($: $T): Promise<string | undefined> {
  const home = ((await $.env.get('HOME')) || (await $.env.get('USERPROFILE')) || '').split('\\').join('/').replace(/[/]+$/, '')
  return home ? `${home}/.claude/status-lines` : undefined
}

async function refresh($: $T): Promise<void> {
  try {
    const dir = await dirOf($)
    if (!dir || !(await $.fs.exists(dir))) return
    const out: StatusLine[] = []
    for (const f of await $.fs.list(dir)) {
      if (f.kind !== 'file' || !f.name.endsWith('.txt') || f.name.includes('.tmp.')) continue
      const text = (await $.fs.read(`${dir}/${f.name}`)).trim()
      if (text) out.push({ name: f.name.replace(/[.]txt$/, ''), text })
    }
    out.sort((a, b) => a.name.localeCompare(b.name))
    await update($, lines, () => out)
  } catch {
    // The last list stands.
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({ name: 'status-pane', description: 'Show the status lines of the mods in a sidebar pane' })
      void $.ui.open({ id: PANE, title: TITLE })
      void refresh($)
      $.clock.every(EVERY_MS, () => void refresh($))
    } catch {
      // The pane is cosmetic; never block the session start.
    }
    return next(e)
  })

  on('command.run', { command: 'status-pane' }, async $ => {
    try {
      const opened = await $.ui.open({ id: PANE, title: TITLE })
      await refresh($)
      return { text: opened.isPlaced ? 'Status pane opened.' : `The status pane waits to be placed: ${opened.reason}` }
    } catch (err) {
      return { text: `status-pane: could not open the pane (${err instanceof Error ? err.message : String(err)}).` }
    }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const list = await read($, lines)
    return (
      <Box flexDirection="column">
        {list.length === 0 && <Text dimColor>No status lines yet.</Text>}
        {list.map(l => (
          <Box flexDirection="column" marginBottom={1}>
            <Text bold>{l.name}</Text>
            <Text>{l.text}</Text>
          </Box>
        ))}
      </Box>
    )
  })
}
