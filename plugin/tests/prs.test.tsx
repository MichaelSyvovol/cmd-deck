import { expect, test } from 'claude-code/testing'

import { ghQueryArgv, parseGithub } from '../hooks/gh-query'
import { mergeArgv, stateNote } from '../hooks/prs'

// Invented fixture in the shape `gh api graphql` returns.
const node = (over: Record<string, unknown> = {}) => ({
  number: 7,
  title: 'feat: add thing',
  url: 'https://github.com/octo/app/pull/7',
  isDraft: false,
  mergeable: 'MERGEABLE',
  mergeStateStatus: 'CLEAN',
  reviewDecision: null,
  author: { login: 'octo' },
  repository: { nameWithOwner: 'octo/app', squashMergeAllowed: true, viewerDefaultMergeMethod: 'MERGE' },
  commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
  ...over,
})
const reply = (...nodes: unknown[]) => JSON.stringify({ data: { prs: { nodes }, issues: { issueCount: 0, nodes: [] } } })

test('parseGithub reads each PR and skips nodes that are not PRs', () => {
  const { prs: list } = parseGithub(reply(node(), {}, node({ number: 8, isDraft: true, commits: { nodes: [{ commit: { statusCheckRollup: null } }] } })))

  expect(list.map(p => p.id)).toEqual(['octo/app#7', 'octo/app#8'])
  expect(list[0]).toMatchObject({ checks: 'SUCCESS', review: 'NONE', canMerge: true, method: 'squash' })
  expect(list[1]).toMatchObject({ checks: 'NONE', canMerge: false })
  expect(stateNote(list[1]!)).toBe('draft')
})

test('a conflicting PR has no merge button; a repo without squash uses its own default', () => {
  const { prs: [dirty, rebase] } = parseGithub(reply(
    node({ mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY' }),
    node({ number: 9, repository: { nameWithOwner: 'octo/lib', squashMergeAllowed: false, viewerDefaultMergeMethod: 'REBASE' } }),
  ))

  expect(dirty!.canMerge).toBe(false)
  expect(stateNote(dirty!)).toBe('conflicts')
  expect(mergeArgv(rebase!)).toEqual(['gh', 'pr', 'merge', '9', '-R', 'octo/lib', '--rebase'])
})

test('the search is scoped to the login and passed as one argument', () => {
  const argv = ghQueryArgv('octo')

  expect(argv.slice(0, 3)).toEqual(['gh', 'api', 'graphql'])
  expect(argv).toContain('prs=is:pr is:open archived:false user:octo sort:updated-desc')
})

const PR_PANE = {
  plugin: 'cmd-deck',
  component: 'Pane',
  requestId: 'cmd-deck',
  props: { title: 'Pull requests', isFocused: true, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

test('/prs-panel lists open PRs and merges only on the second press', async ($, on) => {
  const runs: string[][] = []
  on('process.run', (_, e) => {
    const argv = [...(e as { argv: readonly string[] }).argv]
    runs.push(argv)
    if (argv[1] === 'api' && argv[2] === 'user') return { value: { exitCode: 0, stdout: 'octo\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (argv[1] === 'api') return { value: { exitCode: 0, stdout: reply(node()), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 0 }))

  await $.command.run({ command: 'prs-panel', args: '' } as never)

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PR_PANE, surface })
    await ui.drawn()
    expect(await ui.find({ key: 'merge:octo/app#7' })).toBeTruthy()
    await ui.unmount()
  }

  const ui = await $.ui.mount({ ...PR_PANE, surface: 'terminal' })
  await ui.drawn()
  await ui.press({ key: 'merge:octo/app#7' })
  expect(runs.some(a => a[1] === 'pr')).toBe(false)

  await ui.drawn()
  await ui.press({ key: 'merge:octo/app#7' })
  expect(runs.filter(a => a[1] === 'pr')).toEqual([['gh', 'pr', 'merge', '7', '-R', 'octo/app', '--squash']])
  await ui.unmount()
})

test('a gh failure shows in the pane instead of a list', async ($, on) => {
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: 'gh: not logged in\n', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))

  await $.command.run({ command: 'prs-panel', args: '' } as never)
  const ui = await $.ui.mount({ ...PR_PANE, surface: 'terminal' })
  await ui.drawn()

  expect(await ui.find({ type: 'Text', text: /not logged in/ })).toBeTruthy()
  await ui.unmount()
})
