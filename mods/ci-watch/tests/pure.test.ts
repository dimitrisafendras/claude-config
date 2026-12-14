import { expect, test } from 'claude-code/testing'
import { dayOf, deployOf, isFlaky, nextMidnight, parseFlaky, roleOf, ticketOf, verdictOf, VERIFY_RE, type Watch } from '../hooks/register'
import { autoMergeDecision, isRuleBlockOnly, methodFor, notGreenChecks, productionReason, type MergeInput } from '../hooks/merge-rules'

const run = (name: string, conclusion: string | undefined, startedAt: string, status = 'COMPLETED') => ({
  __typename: 'CheckRun',
  name,
  workflowName: name,
  status,
  conclusion,
  startedAt,
  detailsUrl: `https://github.com/acme/web-app/actions/runs/${startedAt.replace(/\D/g, '')}/job/1`,
})

test('a cancelled run that a newer run of the same check replaced is not a failure', () => {
  const older = run('record', 'CANCELLED', '2026-01-01T10:00:00Z')
  expect(verdictOf({ state: 'OPEN', statusCheckRollup: [older, run('record', 'SUCCESS', '2026-01-01T10:00:05Z')] }).verdict).toBe('green')
  expect(
    verdictOf({ state: 'OPEN', statusCheckRollup: [older, run('record', undefined, '2026-01-01T10:00:05Z', 'IN_PROGRESS')] }).verdict,
  ).toBe('pending')
  const red = verdictOf({ state: 'OPEN', statusCheckRollup: [older, run('record', 'FAILURE', '2026-01-01T10:00:05Z')] })
  expect(red.verdict).toBe('red')
  expect(red.failed.length).toBe(1)
})

test('a cancelled run stays a failure when nothing replaced it', () => {
  const cancelled = run('record', 'CANCELLED', '2026-01-01T10:00:05Z')
  expect(verdictOf({ state: 'OPEN', statusCheckRollup: [cancelled] }).verdict).toBe('red')
  expect(verdictOf({ state: 'OPEN', statusCheckRollup: [cancelled, run('tests', 'SUCCESS', '2026-01-01T10:00:09Z')] }).verdict).toBe('red')
  expect(verdictOf({ state: 'OPEN', statusCheckRollup: [run('record', 'SUCCESS', '2026-01-01T10:00:00Z'), cancelled] }).verdict).toBe('red')
  expect(
    verdictOf({ state: 'OPEN', statusCheckRollup: [run('record', 'CANCELLED', '2026-01-01T10:00:00Z'), cancelled] }).verdict,
  ).toBe('red')
})

test('roleOf: one PR has one owner, and every session computes the same one', () => {
  const now = 1_000_000
  const watch = (sessionId: string, addedAt: number, more: Partial<Watch> = {}): Watch => ({ sessionId, repo: 'o/r', number: 5, addedAt, leaseUntil: now + 60_000, ...more })
  const a = watch('a', 100)
  const b = watch('b', 200)
  // Alone, or with watches of other PRs: the owner.
  expect(roleOf(a, [a], now)).toBe('owner')
  expect(roleOf(a, [a, { ...b, number: 6 }, { ...b, repo: 'x/y' }], now)).toBe('owner')
  // Two live owner watches: the one added first keeps the PR. The repo name has no case. The session id decides a tie.
  expect([roleOf(a, [a, b], now), roleOf(b, [a, b], now)]).toEqual(['owner', 'standby'])
  expect(roleOf(b, [{ ...a, repo: 'O/R' }, b], now)).toBe('standby')
  const tie = watch('c', 100)
  expect([roleOf(a, [a, tie], now), roleOf(tie, [a, tie], now)]).toEqual(['owner', 'standby'])
  // An owner whose lease ran out, or an entry with no lease (before 0.7.0), takes the PR from no live owner.
  expect(roleOf(b, [{ ...a, leaseUntil: now - 1 }, b], now)).toBe('owner')
  expect(roleOf(b, [{ ...a, leaseUntil: undefined }, b], now)).toBe('owner')

  // A standby stays a standby while another session has an owner watch, alive or not: an ended owner goes through the claim.
  const s = watch('s', 300, { standby: true })
  expect(roleOf(s, [a, s], now)).toBe('standby')
  expect(roleOf(s, [{ ...a, leaseUntil: now - 1 }, s], now)).toBe('standby')
  // It does not go back to an owner that is first again: only the claim or a lost owner watch changes the owner.
  expect(roleOf(a, [a, s], now)).toBe('owner')
  // No owner watch left: the first live standby becomes the owner, and only that one.
  const t = watch('t', 400, { standby: true })
  expect([roleOf(s, [s, t], now), roleOf(t, [s, t], now)]).toEqual(['owner', 'standby'])
  expect(roleOf(t, [{ ...s, leaseUntil: now - 1 }, t], now)).toBe('owner')
  expect(roleOf(s, [s], now)).toBe('owner')
})

test('deployOf reads the newest run of each deploy workflow', () => {
  const run = (workflowName: string, status: string, conclusion = '') => ({ workflowName, status, conclusion })
  expect(deployOf([run('tests', 'completed', 'success')]).state).toBe('none')
  expect(deployOf([run('Deploy staging', 'in_progress'), run('tests', 'completed', 'failure')]).state).toBe('pending')
  expect(deployOf([run('Deploy staging', 'completed', 'success'), run('Deploy staging', 'completed', 'failure')]).state).toBe('success')
  expect(deployOf([run('deploy', 'completed', 'success'), run('staging-smoke', 'completed', 'failure')]).state).toBe('failure')
  expect(deployOf([run('deploy', 'completed', 'skipped')]).state).toBe('success')
})

test('ticketOf finds a ticket id in a PR title, else null', () => {
  expect(ticketOf('[SN-12] Fix it')).toBe('SN-12')
  expect(ticketOf('CU-86c0abc Fix it')).toBe('CU-86c0abc')
  expect(ticketOf('Fix it')).toBe(null)
  expect(ticketOf(undefined)).toBe(null)
})

test('the day of the cap is local, and resets at the next local midnight', () => {
  const t = new Date(2026, 10, 25, 23, 59).getTime()
  expect(dayOf(t)).toBe('2026-11-25')
  expect(new Date(nextMidnight(t)).getTime()).toBe(new Date(2026, 10, 26, 0, 0).getTime())
  expect(dayOf(new Date(nextMidnight(t)).getTime())).toBe('2026-11-26')
})

test('parseFlaky reads repos and patterns; a pattern with no repo is for every repo', () => {
  expect(parseFlaky('')).toEqual([])
  expect(parseFlaky('o/r: e2e*, smoke tests; acme/*: flaky-*\nbuild: linux')).toEqual([
    { repo: 'o/r', patterns: ['e2e*', 'smoke tests'] },
    { repo: 'acme/*', patterns: ['flaky-*'] },
    { repo: '*', patterns: ['build: linux'] },
  ])
  expect(parseFlaky('*: lint')).toEqual([{ repo: '*', patterns: ['lint'] }])
})

test('isFlaky matches the check name of the repo, with * as any text and no case', () => {
  const rules = parseFlaky('O/R: e2e*; acme/*: smoke; *: build: linux')
  expect(isFlaky(rules, 'o/r', 'E2E (chrome)')).toBe(true)
  expect(isFlaky(rules, 'o/r', 'unit e2e')).toBe(false)
  expect(isFlaky(rules, 'x/y', 'e2e')).toBe(false)
  expect(isFlaky(rules, 'acme/web', 'smoke')).toBe(true)
  expect(isFlaky(rules, 'acme/web', 'smoke tests')).toBe(false)
  expect(isFlaky(rules, 'x/y', 'build: linux')).toBe(true)
  expect(isFlaky(parseFlaky('o/r: a.b(c)'), 'o/r', 'a.b(c)')).toBe(true)
  expect(isFlaky(parseFlaky('o/r: a.b'), 'o/r', 'axb')).toBe(false)
})

test('the verify turn is found by its text, also with text before it', () => {
  expect(VERIFY_RE.exec('ci-watch: verify o/r#5 on staging. The deploy run')?.slice(1)).toEqual(['o/r', '5'])
  expect(VERIFY_RE.exec('<context>notes</context>\n\nci-watch: verify a.b/c-d#12 on staging.')?.slice(1)).toEqual(['a.b/c-d', '12'])
  expect(VERIFY_RE.exec('ci-watch: close and clean up after o/r#5.')).toBe(null)
})

// ---------- autoMergeDecision: may ci-watch merge this PR by itself? ----------

const ok = (name = 'test') => ({ __typename: 'CheckRun', name, status: 'COMPLETED', conclusion: 'SUCCESS' })
const base = (): MergeInput => ({
  repo: 'o/r',
  killSwitch: false,
  me: 'me',
  methods: ['squash', 'merge'],
  pr: {
    state: 'OPEN',
    isDraft: false,
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'CLEAN',
    reviewDecision: '',
    statusCheckRollup: [ok(), ok('lint')],
    baseRefName: 'main',
    headRefName: 'feat/SN-1-x',
    title: '[SN-1] Fix it',
    author: { login: 'Me' },
    labels: [],
  },
})
const withPr = (pr: Partial<MergeInput['pr']>): MergeInput => ({ ...base(), pr: { ...base().pr, ...pr } })
const reasons = (i: MergeInput) => {
  const d = autoMergeDecision(i)
  return d.merge ? [] : d.reasons
}

test('green and clean: merges with no rule file, squash when the repo allows it, else merge, else rebase', () => {
  expect(autoMergeDecision(base())).toEqual({ merge: true, method: 'squash' })
  expect(autoMergeDecision({ ...base(), methods: ['rebase', 'merge'] })).toEqual({ merge: true, method: 'merge' })
  expect(autoMergeDecision({ ...base(), methods: ['rebase'] })).toEqual({ merge: true, method: 'rebase' })
  expect(autoMergeDecision({ ...withPr({ reviewDecision: 'APPROVED' }) }).merge).toBe(true)
  expect(methodFor(['merge', 'squash'])).toBe('squash')
  expect(methodFor([])).toBe(undefined)
  expect(methodFor(undefined)).toBe(undefined)
})

test('a draft holds', () => {
  expect(reasons(withPr({ isDraft: true }))).toEqual(['the PR is a draft'])
  expect(reasons(withPr({ isDraft: undefined }))).toEqual(['gh did not say if the PR is a draft'])
})

test('red, pending or no CI holds', () => {
  const failed = { __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'FAILURE' }
  expect(reasons(withPr({ statusCheckRollup: [failed, ok('lint')], mergeStateStatus: 'UNSTABLE' }))).toEqual([
    'CI is not green: test FAILURE',
    'mergeStateStatus is UNSTABLE, not CLEAN',
  ])
  expect(reasons(withPr({ statusCheckRollup: [{ __typename: 'CheckRun', name: 'test', status: 'IN_PROGRESS' }] }))).toEqual(['CI is not green: test IN_PROGRESS'])
  expect(reasons(withPr({ statusCheckRollup: [] }))).toEqual(['no checks reported'])
})

test('the merge rule skips a cancelled run that a newer run of the same check replaced, as the verdict does', () => {
  // The real case: two closure-record runs on one head commit. The concurrency rule of the workflow cancelled the first.
  const cancelled = run('closure-record', 'CANCELLED', '2026-12-10T22:44:50Z')
  const passed = run('closure-record', 'SUCCESS', '2026-12-10T22:44:55Z')
  for (const statusCheckRollup of [[cancelled, passed, ok()], [passed, cancelled, ok()], [cancelled, run('closure-record', 'CANCELLED', '2026-12-10T22:44:52Z'), passed]]) {
    expect(verdictOf({ state: 'OPEN', statusCheckRollup }).verdict).toBe('green')
    expect(notGreenChecks(statusCheckRollup)).toEqual([])
    expect(autoMergeDecision(withPr({ statusCheckRollup }))).toEqual({ merge: true, method: 'squash' })
  }
  // The newer run decides: in progress or failed holds, and the reason names only the newer run.
  const running = run('closure-record', undefined, '2026-12-10T22:44:55Z', 'IN_PROGRESS')
  expect(reasons(withPr({ statusCheckRollup: [cancelled, running] }))).toEqual(['CI is not green: closure-record IN_PROGRESS'])
  expect(reasons(withPr({ statusCheckRollup: [cancelled, run('closure-record', 'FAILURE', '2026-12-10T22:44:55Z')] }))).toEqual(['CI is not green: closure-record FAILURE'])
  // Nothing replaced it (no other run, a run of another check, or an older run): the cancelled run holds, and the verdict is red.
  for (const statusCheckRollup of [[cancelled], [cancelled, ok()], [run('closure-record', 'SUCCESS', '2026-12-10T22:44:00Z'), cancelled]]) {
    expect(verdictOf({ state: 'OPEN', statusCheckRollup }).verdict).toBe('red')
    expect(reasons(withPr({ statusCheckRollup }))).toEqual(['CI is not green: closure-record CANCELLED'])
  }
})

test('a conflict, a block or a branch behind holds: only CLEAN merges', () => {
  expect(reasons(withPr({ mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY' }))).toEqual([
    'the PR has a conflict or is not mergeable (mergeable CONFLICTING)',
    'mergeStateStatus is DIRTY, not CLEAN',
  ])
  expect(reasons(withPr({ mergeStateStatus: 'BEHIND' }))).toEqual(['mergeStateStatus is BEHIND, not CLEAN'])
  expect(reasons(withPr({ mergeStateStatus: 'BLOCKED' }))).toEqual(['mergeStateStatus is BLOCKED, not CLEAN'])
})

test('requested changes hold', () => {
  expect(reasons(withPr({ reviewDecision: 'CHANGES_REQUESTED' }))).toEqual(['a reviewer requested changes'])
})

test('the kill switch holds', () => {
  expect(reasons({ ...base(), killSwitch: true })).toEqual(['the kill switch ~/.claude/autonomy.off is on'])
})

test('a PR that is not yours holds, and an unknown login holds', () => {
  expect(reasons(withPr({ author: { login: 'someone' } }))).toEqual(['the PR is by @someone, not by you'])
  expect(reasons(withPr({ author: null }))).toEqual(['the PR is by an unknown author, not by you'])
  expect(reasons({ ...base(), me: undefined })).toEqual(['ci-watch cannot tell your GitHub login (gh api user failed)'])
})

test('a production release never merges automatically', () => {
  for (const pr of [
    { baseRefName: 'production' },
    { baseRefName: 'release/2026.11' },
    { baseRefName: 'prod' },
    { headRefName: 'release/v1.4.0' },
    { title: 'Release v1.4.0' },
    { title: 'chore(release): 1.4.0' },
    { title: 'Deploy to production' },
    { labels: [{ name: 'release' }] },
  ]) {
    const r = reasons(withPr(pr))
    expect(r.length).toBe(1)
    expect(r[0]).toContain('it is a production release')
  }
  expect(productionReason(base().pr)).toBe(undefined)
  expect(productionReason({ title: 'Fix the release notes link' })).toBe(undefined)
})

test('an unknown or empty list of merge methods holds', () => {
  const why = ['ci-watch cannot tell which merge method the repo allows (gh repo view)']
  expect(reasons({ ...base(), methods: undefined })).toEqual(why)
  expect(reasons({ ...base(), methods: [] })).toEqual(why)
})

test('no rule of this setup holds a PR: a needed approval is the repo branch protection, seen as mergeStateStatus', () => {
  expect(reasons(withPr({ reviewDecision: 'REVIEW_REQUIRED', mergeStateStatus: 'CLEAN' }))).toEqual([])
  expect(reasons(withPr({ reviewDecision: 'REVIEW_REQUIRED', mergeStateStatus: 'BLOCKED' }))).toEqual(['mergeStateStatus is BLOCKED, not CLEAN'])
})

test('isRuleBlockOnly: true only when a branch rule is the one thing in the way', () => {
  expect(isRuleBlockOnly(autoMergeDecision(withPr({ mergeStateStatus: 'BLOCKED' })))).toBe(true)
  expect(isRuleBlockOnly(autoMergeDecision(withPr({ mergeStateStatus: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED' })))).toBe(true)
  expect(isRuleBlockOnly(autoMergeDecision(withPr({ mergeStateStatus: 'CLEAN' })))).toBe(false)
  expect(isRuleBlockOnly(autoMergeDecision(withPr({ mergeStateStatus: 'BEHIND' })))).toBe(false)
  expect(isRuleBlockOnly(autoMergeDecision(withPr({ mergeStateStatus: 'BLOCKED', reviewDecision: 'CHANGES_REQUESTED' })))).toBe(false)
  expect(isRuleBlockOnly(autoMergeDecision(withPr({ mergeStateStatus: 'BLOCKED', isDraft: true })))).toBe(false)
  expect(isRuleBlockOnly(autoMergeDecision(withPr({ mergeStateStatus: 'BLOCKED', baseRefName: 'production' })))).toBe(false)
})

test('every reason is named at once', () => {
  const r = reasons({ ...withPr({ isDraft: true, author: { login: 'x' }, baseRefName: 'production' }), killSwitch: true })
  expect(r.length).toBe(4)
})
