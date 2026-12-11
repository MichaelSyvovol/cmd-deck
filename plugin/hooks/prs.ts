import type { MergeMethod, Pr } from '../types'

type Node = {
  number?: number
  title?: string
  url?: string
  isDraft?: boolean
  mergeable?: string
  mergeStateStatus?: string
  reviewDecision?: string | null
  author?: { login?: string } | null
  repository?: { nameWithOwner?: string; squashMergeAllowed?: boolean; viewerDefaultMergeMethod?: string }
  commits?: { nodes?: { commit?: { statusCheckRollup?: { state?: string; contexts?: { nodes?: unknown[] } } | null } }[] }
  reviewThreads?: { nodes?: { isResolved?: boolean }[] }
}

// Squash first (workspace rule: PRs are squash-merged); the repo's default where squash is off.
const methodOf = (repo: Node['repository']): MergeMethod => {
  if (repo?.squashMergeAllowed !== false) return 'squash'
  return repo.viewerDefaultMergeMethod === 'REBASE' ? 'rebase' : 'merge'
}

export const FAILING_RUN = ['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED']

type Ctx = {
  __typename?: string; id?: string; name?: string; conclusion?: string; context?: string; state?: string
  annotations?: { nodes?: { message?: string }[] }
}

// GitHub's own annotation on a job it never ran: Actions billing/spending limit, or no runner picked it up.
const NOT_STARTED = /job was not started|not acquired by runner|spending limit|billing/i

const isNotStarted = (c: Ctx) => NOT_STARTED.test(c.annotations?.nodes?.[0]?.message ?? '')

const isFailedRun = (c: Ctx) => c?.__typename === 'CheckRun' && FAILING_RUN.includes(c.conclusion ?? '')

// Names of the checks that really failed, from the rollup's contexts.
export const failedChecks = (contexts: unknown[]): string[] =>
  (contexts as Ctx[]).flatMap(c =>
    isFailedRun(c) && !isNotStarted(c) ? [c.name ?? 'check']
      : c?.__typename === 'StatusContext' && (c.state === 'FAILURE' || c.state === 'ERROR') ? [c.context ?? 'status']
      : [])

// Names of the checks GitHub marked failed without running them.
export const notRunChecks = (contexts: unknown[]): string[] =>
  (contexts as Ctx[]).flatMap(c => (isFailedRun(c) && isNotStarted(c) ? [c.name ?? 'check'] : []))

export const isReady = (pr: Omit<Pr, 'isReady'>, unresolvedThreads: number, mergeable: string): boolean =>
  !pr.isDraft && mergeable === 'MERGEABLE' && (pr.checks === 'SUCCESS' || pr.checks === 'NONE')
  && pr.review !== 'CHANGES_REQUESTED' && pr.review !== 'REVIEW_REQUIRED' && unresolvedThreads === 0

// A run with a note is read as if the main query had fetched its annotation.
const withNotes = (contexts: unknown[], notes: Record<string, string>) =>
  (contexts as Ctx[]).map(c => (c?.id && notes[c.id] ? { ...c, annotations: { nodes: [{ message: notes[c.id] }] } } : c))

export const parsePrNodes = (nodes: unknown[], notes: Record<string, string> = {}): Pr[] =>
  (nodes as Node[])
    .filter(n => typeof n?.number === 'number' && n.repository?.nameWithOwner)
    .map(n => {
      const rollup = n.commits?.nodes?.[0]?.commit?.statusCheckRollup
      const pr = {
        id: `${n.repository!.nameWithOwner}#${n.number}`,
        repo: n.repository!.nameWithOwner!,
        number: n.number!,
        title: n.title ?? '',
        url: n.url ?? '',
        author: n.author?.login ?? 'ghost',
        isDraft: Boolean(n.isDraft),
        checks: rollup?.state ?? 'NONE',
        review: n.reviewDecision ?? 'NONE',
        mergeState: n.mergeStateStatus ?? 'UNKNOWN',
        // GitHub enforces protections itself; this only hides the button where a merge cannot work.
        canMerge: !n.isDraft && n.mergeable !== 'CONFLICTING',
        method: methodOf(n.repository),
        failed: failedChecks(withNotes(rollup?.contexts?.nodes ?? [], notes)),
        notRun: notRunChecks(withNotes(rollup?.contexts?.nodes ?? [], notes)),
      }
      const open = (n.reviewThreads?.nodes ?? []).filter(t => t?.isResolved === false).length
      return { ...pr, isReady: isReady(pr, open, n.mergeable ?? '') }
    })

export const mergeArgv = (pr: Pr) => ['gh', 'pr', 'merge', String(pr.number), '-R', pr.repo, `--${pr.method}`]

// Badge text and color for each state the row shows.
export const checksBadge = (s: string, failed: string[] = [], notRun: string[] = []) =>
  s === 'SUCCESS' ? { text: '✓ CI', color: 'green' }
    : (s === 'FAILURE' || s === 'ERROR') && failed.length === 0 && notRun.length > 0
      ? { text: '⊘ CI not run · billing or no runner', color: 'yellow' }
    : s === 'FAILURE' || s === 'ERROR' ? { text: `✗ CI${failed.length ? ` ${failed[0]}${failed.length > 1 ? ` +${failed.length - 1}` : ''}` : ''}`, color: 'red' }
    : s === 'PENDING' || s === 'EXPECTED' ? { text: '● CI', color: 'yellow' }
    : { text: 'no CI', color: undefined }

export const reviewBadge = (s: string) =>
  s === 'APPROVED' ? { text: 'approved', color: 'green' }
    : s === 'CHANGES_REQUESTED' ? { text: 'changes requested', color: 'red' }
    : s === 'REVIEW_REQUIRED' ? { text: 'review required', color: 'yellow' }
    : undefined

export const stateNote = (pr: Pr) =>
  pr.isDraft ? 'draft'
    : pr.mergeState === 'DIRTY' ? 'conflicts'
    : pr.mergeState === 'BEHIND' ? 'behind base'
    : pr.mergeState === 'BLOCKED' ? 'blocked by rules'
    : undefined

// First non-empty line of gh's error output, for a toast.
export const firstLine = (text: string) => text.split(/\r?\n/).map(s => s.trim()).find(Boolean) ?? 'gh failed'
