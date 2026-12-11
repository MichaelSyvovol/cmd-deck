import type { MergeMethod, Pr } from '../types'

// One GraphQL search: open PRs in every repo the login owns, with merge, CI and review state.
export const PR_QUERY =
  'query($q:String!){search(query:$q,type:ISSUE,first:50){nodes{... on PullRequest{' +
  'number title url isDraft mergeable mergeStateStatus reviewDecision author{login} ' +
  'repository{nameWithOwner squashMergeAllowed viewerDefaultMergeMethod} ' +
  'commits(last:1){nodes{commit{statusCheckRollup{state}}}}}}}}'

export const prSearch = (login: string) => `is:pr is:open archived:false user:${login} sort:updated-desc`

export const prQueryArgv = (login: string) => ['gh', 'api', 'graphql', '-f', `query=${PR_QUERY}`, '-f', `q=${prSearch(login)}`]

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
  commits?: { nodes?: { commit?: { statusCheckRollup?: { state?: string } | null } }[] }
}

// Squash first (workspace rule: PRs are squash-merged); the repo's default where squash is off.
const methodOf = (repo: Node['repository']): MergeMethod => {
  if (repo?.squashMergeAllowed !== false) return 'squash'
  return repo.viewerDefaultMergeMethod === 'REBASE' ? 'rebase' : 'merge'
}

export const parsePrs = (json: string): Pr[] => {
  const nodes = (JSON.parse(json)?.data?.search?.nodes ?? []) as Node[]
  return nodes
    .filter(n => typeof n?.number === 'number' && n.repository?.nameWithOwner)
    .map(n => ({
      id: `${n.repository!.nameWithOwner}#${n.number}`,
      repo: n.repository!.nameWithOwner!,
      number: n.number!,
      title: n.title ?? '',
      url: n.url ?? '',
      author: n.author?.login ?? 'ghost',
      isDraft: Boolean(n.isDraft),
      checks: n.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state ?? 'NONE',
      review: n.reviewDecision ?? 'NONE',
      mergeState: n.mergeStateStatus ?? 'UNKNOWN',
      // GitHub enforces protections itself; this only hides the button where a merge cannot work.
      canMerge: !n.isDraft && n.mergeable !== 'CONFLICTING',
      method: methodOf(n.repository),
    }))
}

export const mergeArgv = (pr: Pr) => ['gh', 'pr', 'merge', String(pr.number), '-R', pr.repo, `--${pr.method}`]

// Badge text and color for each state the row shows.
export const checksBadge = (s: string) =>
  s === 'SUCCESS' ? { text: '✓ CI', color: 'green' }
    : s === 'FAILURE' || s === 'ERROR' ? { text: '✗ CI', color: 'red' }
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
