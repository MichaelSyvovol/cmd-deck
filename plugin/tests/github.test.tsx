import { expect, test } from 'claude-code/testing'

import { GH_QUERY, failingRunIds, ghQueryArgv, notesArgv, parseGithub, parseNotes } from '../hooks/gh-query'
import { groupByStatus, parseIssueNodes } from '../hooks/issues'
import { checksBadge, failedChecks, isReady, notRunChecks } from '../hooks/prs'

const base = {
  id: 'octo/app#7', repo: 'octo/app', number: 7, title: 't', url: 'u', author: 'octo', isDraft: false,
  checks: 'SUCCESS', review: 'NONE', mergeState: 'CLEAN', canMerge: true, method: 'squash' as const, failed: [] as string[], notRun: [] as string[],
}

test('ready: clean, mergeable, green or no checks, no open threads, review not blocking', () => {
  expect(isReady(base, 0, 'MERGEABLE')).toBe(true)
  expect(isReady({ ...base, checks: 'NONE' }, 0, 'MERGEABLE')).toBe(true)
  expect(isReady({ ...base, checks: 'PENDING' }, 0, 'MERGEABLE')).toBe(false)
  expect(isReady({ ...base, checks: 'FAILURE' }, 0, 'MERGEABLE')).toBe(false)
  expect(isReady({ ...base, review: 'CHANGES_REQUESTED' }, 0, 'MERGEABLE')).toBe(false)
  expect(isReady({ ...base, review: 'REVIEW_REQUIRED' }, 0, 'MERGEABLE')).toBe(false)
  expect(isReady(base, 1, 'MERGEABLE')).toBe(false)
  expect(isReady({ ...base, isDraft: true }, 0, 'MERGEABLE')).toBe(false)
  expect(isReady(base, 0, 'CONFLICTING')).toBe(false)
})

test('failedChecks names failing runs and contexts', () => {
  expect(failedChecks([
    { __typename: 'CheckRun', name: 'test (ubuntu)', conclusion: 'FAILURE' },
    { __typename: 'CheckRun', name: 'lint', conclusion: 'SUCCESS' },
    { __typename: 'StatusContext', context: 'ci/legacy', state: 'ERROR' },
    { __typename: 'CheckRun', name: 'e2e', conclusion: 'TIMED_OUT' },
  ])).toEqual(['test (ubuntu)', 'ci/legacy', 'e2e'])
})

test('checks GitHub never started are kept apart from real failures', () => {
  const billing = { nodes: [{ message: 'The job was not started because recent account payments have failed or your spending limit needs to be increased.' }] }
  const noRunner = { nodes: [{ message: 'The job was not acquired by Runner of type hosted even after multiple attempts' }] }
  const ctx = [
    { __typename: 'CheckRun', name: 'test (ubuntu)', conclusion: 'FAILURE', annotations: billing },
    { __typename: 'CheckRun', name: 'test (macos)', conclusion: 'CANCELLED', annotations: noRunner },
    { __typename: 'CheckRun', name: 'lint', conclusion: 'FAILURE', annotations: { nodes: [{ message: 'Process completed with exit code 1.' }] } },
  ]
  expect(failedChecks(ctx)).toEqual(['lint'])
  expect(notRunChecks(ctx)).toEqual(['test (ubuntu)', 'test (macos)'])
  expect(checksBadge('FAILURE', [], ['test (ubuntu)'])).toEqual({ text: '⊘ CI not run · billing or no runner', color: 'yellow' })
  expect(checksBadge('FAILURE', ['lint'], ['test (ubuntu)'])).toEqual({ text: '✗ CI lint', color: 'red' })
})

const issueNode = (over: Record<string, unknown> = {}) => ({
  number: 5, title: 'bug', url: 'https://github.com/octo/app/issues/5', repository: { nameWithOwner: 'octo/app' },
  labels: { nodes: [{ name: 'bug' }] }, projectItems: { nodes: [] }, ...over,
})

test('issues take the first project Status that is set', () => {
  const [a, b] = parseIssueNodes([
    issueNode({ projectItems: { nodes: [{ fieldValueByName: null }, { fieldValueByName: { name: 'In progress' } }] } }),
    issueNode({ number: 6 }),
  ])
  expect(a!.status).toBe('In progress')
  expect(b!.status).toBeUndefined()
  expect(a).toMatchObject({ id: 'octo/app#5', labels: ['bug'] })
})

test('groupByStatus keeps first-seen order and puts no status last', () => {
  const mk = (status?: string) => ({ id: String(status), repo: 'r', number: 1, title: '', url: '', labels: [], status })
  expect(groupByStatus(['Todo', undefined, 'In progress', 'Todo'].map(mk)).map(g => g.status))
    .toEqual(['Todo', 'In progress', 'No project status'])
})

test('parseGithub reads both searches and the issue total', () => {
  const prNode = {
    number: 7, title: 't', url: 'u', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: null,
    author: { login: 'octo' }, repository: { nameWithOwner: 'octo/app', squashMergeAllowed: true },
    commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS', contexts: { nodes: [] } } } }] },
    reviewThreads: { nodes: [{ isResolved: true }] },
  }
  const out = parseGithub(JSON.stringify({ data: { prs: { nodes: [prNode] }, issues: { issueCount: 73, nodes: [issueNode(), issueNode({ number: 6 })] } } }))
  expect(out.prs).toHaveLength(1)
  expect(out.prs[0]).toMatchObject({ isReady: true, failed: [] })
  expect(out.issues).toHaveLength(2)
  expect(out.issueTotal).toBe(73)
})

test('parseGithub wires ready and failed checks from a raw node', () => {
  const raw = (state: string, contexts: unknown[], isResolved: boolean) => ({
    number: 7, title: 't', url: 'u', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: null,
    author: { login: 'octo' }, repository: { nameWithOwner: 'octo/app', squashMergeAllowed: true },
    commits: { nodes: [{ commit: { statusCheckRollup: { state, contexts: { nodes: contexts } } } }] },
    reviewThreads: { nodes: [{ isResolved }] },
  })
  const parse = (node: unknown) => parseGithub(JSON.stringify({ data: { prs: { nodes: [node] }, issues: { issueCount: 0, nodes: [] } } })).prs[0]
  expect(parse(raw('FAILURE', [{ __typename: 'CheckRun', name: 'test (ubuntu)', conclusion: 'FAILURE' }], false)))
    .toMatchObject({ isReady: false, failed: ['test (ubuntu)'] })
  expect(parse(raw('SUCCESS', [], true))).toMatchObject({ isReady: true, failed: [] })
})

const redRaw = (contexts: unknown[]) => JSON.stringify({ data: { prs: { nodes: [{
  number: 7, title: 't', url: 'u', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: null,
  author: { login: 'octo' }, repository: { nameWithOwner: 'octo/app', squashMergeAllowed: true },
  commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE', contexts: { nodes: contexts } } } }] },
  reviewThreads: { nodes: [] },
}] }, issues: { issueCount: 0, nodes: [] } } })

test('the main query leaves annotations to a second, small query', () => {
  expect(GH_QUERY).not.toContain('annotations')
  expect(GH_QUERY).toContain('CheckRun{id name conclusion}')
})

test('failingRunIds lists only failing check runs', () => {
  const raw = redRaw([
    { __typename: 'CheckRun', id: 'CR_1', name: 'test', conclusion: 'FAILURE' },
    { __typename: 'CheckRun', id: 'CR_2', name: 'lint', conclusion: 'SUCCESS' },
  ])
  expect(failingRunIds(raw)).toEqual(['CR_1'])
})

test('notesArgv sends each id as ids[]', () => {
  expect(notesArgv(['A', 'B']).slice(-4)).toEqual(['-f', 'ids[]=A', '-f', 'ids[]=B'])
})

test('parseNotes maps a run id to its first annotation message', () => {
  const json = JSON.stringify({ data: { nodes: [{ id: 'CR_1', annotations: { nodes: [{ message: 'm' }] } }, { id: 'CR_2', annotations: { nodes: [] } }, null] } })
  expect(parseNotes(json)).toEqual({ CR_1: 'm' })
})

test('a note on a failing run moves it from failed to not run', () => {
  const raw = redRaw([{ __typename: 'CheckRun', id: 'CR_1', name: 'test', conclusion: 'FAILURE' }])
  expect(parseGithub(raw).prs[0]).toMatchObject({ failed: ['test'], notRun: [] })
  const notes = { CR_1: 'The job was not started because recent account payments have failed' }
  expect(parseGithub(raw, notes).prs[0]).toMatchObject({ failed: [], notRun: ['test'] })
})

test('ghQueryArgv sends both searches as variables', () => {
  const argv = ghQueryArgv('octo')
  expect(argv.slice(0, 3)).toEqual(['gh', 'api', 'graphql'])
  expect(argv).toContain('prs=is:pr is:open archived:false user:octo sort:updated-desc')
  expect(argv).toContain('issues=is:issue is:open archived:false assignee:octo sort:updated-desc')
})
