import type { Issue, Pr } from '../types'
import { issueSearch, parseIssueNodes } from './issues'
import { parsePrNodes } from './prs'

export const prSearch = (login: string) => `is:pr is:open archived:false user:${login} sort:updated-desc`

// One request for both lists: open PRs in the login's repos, and open issues assigned to the login.
export const GH_QUERY =
  'query($prs:String!,$issues:String!){' +
  'prs:search(query:$prs,type:ISSUE,first:50){nodes{... on PullRequest{' +
  'number title url isDraft mergeable mergeStateStatus reviewDecision author{login} ' +
  'repository{nameWithOwner squashMergeAllowed viewerDefaultMergeMethod} ' +
  'reviewThreads(first: 50){nodes{isResolved}} ' +
  'commits(last:1){nodes{commit{statusCheckRollup{state contexts(first: 30){nodes{__typename ' +
  '... on CheckRun{id name conclusion} ... on StatusContext{context state}}}}}}}}}} ' +
  'issues:search(query:$issues,type:ISSUE,first:50){issueCount nodes{... on Issue{' +
  'number title url repository{nameWithOwner} labels(first: 5){nodes{name}} ' +
  'projectItems(first: 5){nodes{fieldValueByName(name: "Status"){... on ProjectV2ItemFieldSingleSelectValue{name}}}}}}}}'

export const ghQueryArgv = (login: string) =>
  ['gh', 'api', 'graphql', '-f', `query=${GH_QUERY}`, '-f', `prs=${prSearch(login)}`, '-f', `issues=${issueSearch(login)}`]

// Annotations only for failing runs, in a second small query: GitHub's own "job was not started" note tells billing from a real failure.
export const NOTES_QUERY = 'query($ids:[ID!]!){nodes(ids:$ids){... on CheckRun{id annotations(first: 1){nodes{message}}}}}'

export const notesArgv = (ids: string[]) =>
  ['gh', 'api', 'graphql', '-f', `query=${NOTES_QUERY}`, ...ids.flatMap(id => ['-f', `ids[]=${id}`])]

const FAILING = ['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED']

// shortcut: nodes(ids:) takes 100 ids, so only the first 100 failing runs get a note; page it if a deck ever has more.
export const failingRunIds = (json: string): string[] => {
  const prs = (JSON.parse(json)?.data?.prs?.nodes ?? []) as any[]
  const ids = prs.flatMap(n => (n?.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts?.nodes ?? []) as any[])
    .filter(c => c?.__typename === 'CheckRun' && c.id && FAILING.includes(c.conclusion)).map(c => c.id as string)
  return ids.slice(0, 100)
}

export const parseNotes = (json: string): Record<string, string> => {
  const out: Record<string, string> = {}
  for (const n of (JSON.parse(json)?.data?.nodes ?? []) as any[]) {
    const message = n?.annotations?.nodes?.[0]?.message
    if (n?.id && message) out[n.id] = message
  }
  return out
}

export const parseGithub = (json: string, notes: Record<string, string> = {}): { prs: Pr[]; issues: Issue[]; issueTotal: number } => {
  const data = JSON.parse(json)?.data
  const issues = parseIssueNodes(data?.issues?.nodes ?? [])
  return { prs: parsePrNodes(data?.prs?.nodes ?? [], notes), issues, issueTotal: data?.issues?.issueCount ?? issues.length }
}
