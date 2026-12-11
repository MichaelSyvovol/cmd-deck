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

const FAILING_RUN = ['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED']

type Ctx = { __typename?: string; name?: string; conclusion?: string; context?: string; state?: string }

// Names of the checks that failed, from the rollup's contexts.
export const failedChecks = (contexts: unknown[]): string[] =>
  (contexts as Ctx[]).flatMap(c =>
    c?.__typename === 'CheckRun' && FAILING_RUN.includes(c.conclusion ?? '') ? [c.name ?? 'check']
      : c?.__typename === 'StatusContext' && (c.state === 'FAILURE' || c.state === 'ERROR') ? [c.context ?? 'status']
      : [])

export const isReady = (pr: Omit<Pr, 'isReady'>, unresolvedThreads: number, mergeable: string): boolean =>
  !pr.isDraft && mergeable === 'MERGEABLE' && (pr.checks === 'SUCCESS' || pr.checks === 'NONE')
  && pr.review !== 'CHANGES_REQUESTED' && pr.review !== 'REVIEW_REQUIRED' && unresolvedThreads === 0

export const parsePrNodes = (nodes: unknown[]): Pr[] =>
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
        failed: failedChecks(rollup?.contexts?.nodes ?? []),
      }
      const open = (n.reviewThreads?.nodes ?? []).filter(t => t?.isResolved === false).length
      return { ...pr, isReady: isReady(pr, open, n.mergeable ?? '') }
    })

export const mergeArgv = (pr: Pr) => ['gh', 'pr', 'merge', String(pr.number), '-R', pr.repo, `--${pr.method}`]

// Badge text and color for each state the row shows.
export const checksBadge = (s: string, failed: string[] = []) =>
  s === 'SUCCESS' ? { text: '✓ CI', color: 'green' }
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
