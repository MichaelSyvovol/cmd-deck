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
  '... on CheckRun{name conclusion annotations(first: 1){nodes{message}}} ... on StatusContext{context state}}}}}}}}}} ' +
  'issues:search(query:$issues,type:ISSUE,first:50){issueCount nodes{... on Issue{' +
  'number title url repository{nameWithOwner} labels(first: 5){nodes{name}} ' +
  'projectItems(first: 5){nodes{fieldValueByName(name: "Status"){... on ProjectV2ItemFieldSingleSelectValue{name}}}}}}}}'

export const ghQueryArgv = (login: string) =>
  ['gh', 'api', 'graphql', '-f', `query=${GH_QUERY}`, '-f', `prs=${prSearch(login)}`, '-f', `issues=${issueSearch(login)}`]

export const parseGithub = (json: string): { prs: Pr[]; issues: Issue[]; issueTotal: number } => {
  const data = JSON.parse(json)?.data
  const issues = parseIssueNodes(data?.issues?.nodes ?? [])
  return { prs: parsePrNodes(data?.prs?.nodes ?? []), issues, issueTotal: data?.issues?.issueCount ?? issues.length }
}
