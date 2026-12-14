// Pure logic of the ci-watch auto-merge: may ci-watch merge this green PR by itself?
// No `$` here, so every rule is easy to test and read.
//
// There is one rule for every repository and no rule file: the PR is the user's own, not a draft,
// every check finished and passed, mergeStateStatus is CLEAN (the repository's own branch
// protection says so) and no reviewer requested changes. The repository's own files can still
// stop the merge: the merge turn reads its CLAUDE.md and AGENTS.md first (the `merge-when-green`
// skill). ci-watch itself never names --admin.
//
// A branch rule can be the only thing in the way (`isRuleBlockOnly`): every other condition holds
// and mergeStateStatus is BLOCKED, for example a required review. ci-watch still does not merge.
// It starts one turn that applies the merge rule of the repository's own files, or holds.
//
// Fail closed: any doubt (a field gh did not give, no known merge method) is a hold.

export type Method = 'merge' | 'squash' | 'rebase'

export type CheckEntry = Record<string, unknown>

/** The fields of `gh pr view --json` that the decision reads. */
export type MergePr = {
  state?: string
  isDraft?: boolean
  mergeable?: string
  mergeStateStatus?: string
  reviewDecision?: string | null
  statusCheckRollup?: readonly CheckEntry[] | null
  baseRefName?: string
  headRefName?: string
  title?: string
  author?: { login?: string } | null
  labels?: readonly { name?: string }[] | null
}

export type MergeInput = {
  /** The repo as owner/repo. */
  repo: string
  pr: MergePr
  /** True when ~/.claude/autonomy.off exists (or the check failed). */
  killSwitch: boolean
  /** The GitHub login of the user (`gh api user`), undefined when unknown. */
  me: string | undefined
  /** The merge methods the repo allows (`gh repo view`), undefined when gh did not say. */
  methods: readonly Method[] | undefined
}

export type MergeDecision = { merge: true; method: Method } | { merge: false; reasons: string[] }

/** The reason of a PR that only a branch rule of the repository holds back. */
export const RULE_BLOCK = 'mergeStateStatus is BLOCKED, not CLEAN'

/** True when the PR passed every condition of ci-watch and only a branch rule of the repository blocks the merge. */
export const isRuleBlockOnly = (d: MergeDecision): boolean => !d.merge && d.reasons.length === 1 && d.reasons[0] === RULE_BLOCK

const GREEN_CONCLUSIONS = ['SUCCESS', 'NEUTRAL', 'SKIPPED']

/**
 * True when a cancelled run was replaced: a run of the same check that did not start before it is in progress or
 * has a result other than CANCELLED. A workflow with a concurrency rule cancels its older run on each new event,
 * and the pull request then lists the two runs. Only the newer run says if the check passed.
 * The verdict of a PR (`verdictOf` in register.ts) and the merge rule (`notGreenChecks`) use this one function, so
 * a PR is never green for the one and red for the other.
 */
export function isSuperseded(c: CheckEntry, all: readonly CheckEntry[]): boolean {
  if (c.conclusion !== 'CANCELLED') return false
  const started = c.startedAt

  return all.some(
    o =>
      o !== c &&
      o.name === c.name &&
      o.workflowName === c.workflowName &&
      o.conclusion !== 'CANCELLED' &&
      (typeof o.startedAt !== 'string' || typeof started !== 'string' || o.startedAt >= started),
  )
}

/** Names every check that is not green: pending, failed or of unknown kind. A replaced cancelled run is no check. */
export function notGreenChecks(rollup: readonly CheckEntry[]): string[] {
  const bad: string[] = []
  for (const c of rollup) {
    if (isSuperseded(c, rollup)) continue
    if (c.__typename === 'CheckRun') {
      const name = typeof c.name === 'string' ? c.name : '(unnamed check)'
      if (c.status !== 'COMPLETED') bad.push(`${name} ${String(c.status ?? 'PENDING')}`)
      else if (!GREEN_CONCLUSIONS.includes(String(c.conclusion))) {
        bad.push(`${name} ${String(c.conclusion ?? 'NO_CONCLUSION')}`)
      }
    } else if (c.__typename === 'StatusContext') {
      const name = typeof c.context === 'string' ? c.context : '(unnamed status)'
      if (c.state !== 'SUCCESS') bad.push(`${name} ${String(c.state ?? 'PENDING')}`)
    } else {
      bad.push(`unknown check kind ${String(c.__typename)}`)
    }
  }
  return bad
}

const PROD_BRANCH = /^(prod|production|release|releases|live|stable)([/_-].*)?$/i
const RELEASE_HEAD = /^(release|prod|production)[/_-]/i
const RELEASE_TITLE = /^\s*(\[?release\]?(\s|:|$)|chore\(release\))|\b(production release|release to (prod|production)|deploy to (prod|production))\b/i
const RELEASE_LABEL = /^(release|production|prod|deploy:? ?prod(uction)?)$/i

/** Why a PR is a production release, or undefined. A production release never merges automatically. */
export function productionReason(pr: MergePr): string | undefined {
  if (pr.baseRefName && PROD_BRANCH.test(pr.baseRefName)) return `the base branch ${pr.baseRefName} is a production or release branch`
  if (pr.headRefName && RELEASE_HEAD.test(pr.headRefName)) return `the branch ${pr.headRefName} is a release branch`
  if (pr.title && RELEASE_TITLE.test(pr.title)) return 'the title names a release'
  const label = (pr.labels ?? []).map(l => l.name ?? '').find(n => RELEASE_LABEL.test(n))
  if (label) return `the label "${label}" marks a production release`
  return undefined
}

/** The method of the merge: squash when the repo allows it, else merge, else rebase. */
export function methodFor(allowed: readonly Method[] | undefined): Method | undefined {
  if (!allowed) return undefined
  return (['squash', 'merge', 'rebase'] as const).find(m => allowed.includes(m))
}

/**
 * May ci-watch merge this PR by itself? It merges only when every condition holds: the kill switch
 * is off; the PR is the user's own and not a draft; every check finished and passed (at least one
 * check exists) and mergeStateStatus is CLEAN; no requested changes; it is no production release;
 * and the repo allows a merge method (squash first, never --admin). Otherwise it answers every
 * reason it holds back.
 */
export function autoMergeDecision(input: MergeInput): MergeDecision {
  const { pr } = input
  const reasons: string[] = []
  if (input.killSwitch) reasons.push('the kill switch ~/.claude/autonomy.off is on')
  const author = pr.author?.login
  if (!input.me) reasons.push('ci-watch cannot tell your GitHub login (gh api user failed)')
  else if (!author || author.toLowerCase() !== input.me.toLowerCase()) {
    reasons.push(`the PR is by ${author ? `@${author}` : 'an unknown author'}, not by you`)
  }
  if (pr.state !== 'OPEN') reasons.push(`the state is ${pr.state ?? 'unknown'}, not OPEN`)
  if (pr.isDraft !== false) reasons.push(pr.isDraft ? 'the PR is a draft' : 'gh did not say if the PR is a draft')
  if (pr.mergeable !== 'MERGEABLE' || pr.mergeStateStatus === 'DIRTY') {
    reasons.push(`the PR has a conflict or is not mergeable (mergeable ${pr.mergeable ?? 'unknown'})`)
  }
  const checks = pr.statusCheckRollup ?? []
  const bad = notGreenChecks(checks)
  // No checks can also mean they did not start yet: never "green" for an auto-merge.
  if (checks.length === 0) reasons.push('no checks reported')
  else if (bad.length > 0) reasons.push(`CI is not green: ${bad.join(', ')}`)
  if (pr.mergeStateStatus !== 'CLEAN') reasons.push(`mergeStateStatus is ${pr.mergeStateStatus ?? 'unknown'}, not CLEAN`)
  if (pr.reviewDecision === 'CHANGES_REQUESTED') reasons.push('a reviewer requested changes')
  const prod = productionReason(pr)
  if (prod) reasons.push(`it is a production release (${prod}); a release merges only by hand`)

  const method = methodFor(input.methods)
  if (method === undefined) reasons.push('ci-watch cannot tell which merge method the repo allows (gh repo view)')
  if (reasons.length > 0 || method === undefined) return { merge: false, reasons }
  return { merge: true, method }
}
