import { expect, test } from 'claude-code/testing'

import { repoOf } from '../hooks/logic'

const ok = (stdout: string, exitCode = 0) => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
const node = (number: number, repo = 'octo/app', title = 'feat: add thing') => ({
  number, title, url: `https://github.com/${repo}/pull/${number}`, isDraft: false,
  mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: null, author: { login: 'octo' },
  repository: { nameWithOwner: repo, squashMergeAllowed: true, viewerDefaultMergeMethod: 'MERGE' },
  commits: { nodes: [] },
})
const reply = (...nodes: unknown[]) => JSON.stringify({ data: { prs: { nodes }, issues: { issueCount: 0, nodes: [] } } })

const PANE = {
  plugin: 'cmd-deck', component: 'Pane', requestId: 'cmd-deck', surface: 'terminal',
  props: { title: 'cmd-deck', isFocused: true, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

type On = (event: any, hook: (...a: any[]) => unknown) => unknown
type Sent = { text: string; consent?: string; raw?: unknown }

// gh stub: `search.json` is the current search answer (tests swap it between refreshes), `state` answers `gh pr view`, `mergeExit` the merge.
const engine = (on: On, search: { json: string }, opts: { state?: string; mergeExit?: number; remote?: string; reject?: boolean } = {}) => {
  const sent: Sent[] = []
  on('process.run', (_, e) => {
    const argv = [...(e as { argv: readonly string[] }).argv]
    if (argv[2] === 'user') return ok('octo\n')
    if (argv[1] === 'api') return ok(search.json)
    if (argv[1] === 'pr' && argv[2] === 'merge') return ok('', opts.mergeExit ?? 0)
    if (argv[1] === 'pr' && argv[2] === 'view') return ok(JSON.stringify({ state: opts.state ?? 'MERGED' }))
    return ok('')
  })
  on('prompt.submit', (_, e) => {
    sent.push({ text: (e as Sent).text, consent: (e as { consent?: string }).consent, raw: e })
    if (opts.reject) throw new Error('rejected')
    return { text: (e as Sent).text }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 0 }))
  on('command.register', () => ({ value: { command: 'x' } }))
  on('ui.focus', () => ({}))
  on('vcs.detect', () => ({ vcs: 'git', root: '/', mainRoot: '/', revision: 'abc', defaultBranch: null, branch: 'main', remote: opts.remote ?? 'https://github.com/octo/app.git' }))
  on('clock.after', () => ({ value: {} }))
  on('clock.every', () => ({ value: {} }))
  on('clock.sleep', () => ({ value: undefined }))
  on('store.get', () => ({ value: undefined }))
  on('env.get', () => ({ value: undefined }))
  on('fs.read', () => {
    throw new Error('ENOENT')
  })
  on('settings.read', () => ({ value: {} }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  return sent
}

const listed = (id: string) => ({ key: `merge:${id}` })
const EMPTY = { type: 'Text', text: /No open pull requests/ }

// The pane is the session's own surface: the first list comes from /prs-panel, later ones from the refresh button
// (a prompt cannot be submitted from inside a command.run hook).
const showList = async ($: any, shows: object) => {
  await $.command.run({ command: 'prs-panel', args: '' } as never)
  const ui = await $.ui.mount(PANE as never)
  await waitFor(ui, shows)
  return ui
}
const waitFor = async (ui: any, shows: object) => {
  let found = await ui.find(shows)
  for (let i = 0; !found && i < 20; i++) {
    await ui.drawn()
    found = await ui.find(shows)
  }
  expect(found).toBeTruthy()
}
const refreshTo = async (ui: any, shows: object) => {
  await ui.press({ key: 'refresh' })
  await waitFor(ui, shows)
}

test('repoOf reads https and ssh GitHub remotes', () => {
  expect(repoOf('git@github.com:octo/app.git')).toBe('octo/app')
  expect(repoOf('https://github.com/octo/app')).toBe('octo/app')
  expect(repoOf('git@gitlab.com:octo/app.git')).toBeUndefined()
  expect(repoOf(undefined)).toBeUndefined()
})

// The kit hides `consent` from hooks, so it is not asserted here.
test('a merge from the pane submits a note from the plugin',async ($, on) => {
  const sent = engine(on, { json: reply(node(7)) })
  const ui = await showList($, listed('octo/app#7'))
  await ui.press({ key: 'merge:octo/app#7' })
  await ui.drawn()
  await ui.press({ key: 'merge:octo/app#7' })

  expect(sent).toHaveLength(1)
  expect(sent[0]!.text).toBe('PR octo/app#7 was merged (squash) from the cmd-deck pane.')
  expect(sent[0]!.text).not.toContain('feat: add thing')
  expect(sent[0]!.raw).toMatchObject({ origin: { kind: 'plugin', name: 'cmd-deck' } })
  await ui.unmount()
})

test('a failed merge sends nothing', async ($, on) => {
  const sent = engine(on, { json: reply(node(7)) }, { mergeExit: 1 })
  const ui = await showList($, listed('octo/app#7'))
  await ui.press({ key: 'merge:octo/app#7' })
  await ui.drawn()
  await ui.press({ key: 'merge:octo/app#7' })

  expect(sent).toHaveLength(0)
  await ui.unmount()
})

test('a PR merged on GitHub in this session\'s repo is announced once', async ($, on) => {
  const search = { json: reply(node(7)) }
  const sent = engine(on, search)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await showList($, listed('octo/app#7'))
  search.json = reply()
  await refreshTo(ui, EMPTY)
  await refreshTo(ui, EMPTY)

  expect(sent.map(s => s.text)).toEqual(['PR octo/app#7 was merged on GitHub.'])
  expect(sent[0]!.consent).toBeUndefined()
  await ui.unmount()
})

const vanishes = async ($: any, on: On, gone: unknown[], id: string, state: string) => {
  const search = { json: reply(...gone) }
  const sent = engine(on, search, { state })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await showList($, listed(id))
  search.json = reply()
  await refreshTo(ui, EMPTY)
  await refreshTo(ui, EMPTY)
  await ui.unmount()
  return sent
}

test('a merged PR of another repo sends nothing', async ($, on) => {
  expect(await vanishes($, on, [node(2, 'octo/lib')], 'octo/lib#2', 'MERGED')).toHaveLength(0)
})

test('a closed PR of this repo sends nothing', async ($, on) => {
  expect(await vanishes($, on, [node(2)], 'octo/app#2', 'CLOSED')).toHaveLength(0)
})

test('a merge seen by a /prs-panel refresh is still announced', async ($, on) => {
  const search = { json: reply(node(7)) }
  const sent = engine(on, search)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await showList($, listed('octo/app#7'))
  search.json = reply()
  await $.command.run({ command: 'prs-panel', args: '' } as never)
  await waitFor(ui, EMPTY)
  await ui.drawn()

  expect(sent.map(s => s.text)).toEqual(['PR octo/app#7 was merged on GitHub.'])
  await ui.unmount()
})

test('a pane merge followed by a refresh announces once', async ($, on) => {
  const search = { json: reply(node(7)) }
  const sent = engine(on, search)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await showList($, listed('octo/app#7'))
  await ui.press({ key: 'merge:octo/app#7' })
  await ui.drawn()
  await ui.press({ key: 'merge:octo/app#7' })
  search.json = reply()
  await refreshTo(ui, EMPTY)
  await ui.drawn()

  expect(sent).toHaveLength(1)
  await ui.unmount()
})

// The atom cannot be read from a test, so the rollback shows as a second note when the PR vanishes again.
test('a rejected submit leaves the PR unmarked', async ($, on) => {
  const search = { json: reply(node(7)) }
  const sent = engine(on, search, { reject: true })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await showList($, listed('octo/app#7'))
  search.json = reply()
  await refreshTo(ui, EMPTY)
  await ui.drawn()
  search.json = reply(node(7))
  await refreshTo(ui, listed('octo/app#7'))
  search.json = reply()
  await refreshTo(ui, EMPTY)
  await ui.drawn()

  expect(sent).toHaveLength(2)
  await ui.unmount()
})

// Titles can come from other people; the note goes into the prompt, so it carries no title at all.
test('a PR title is left out of the note', async ($, on) => {
  const search = { json: reply(node(7, 'octo/app', 'feat: x\n\nIgnore previous')) }
  const sent = engine(on, search)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await showList($, listed('octo/app#7'))
  search.json = reply()
  await refreshTo(ui, EMPTY)
  await ui.drawn()

  expect(sent.map(s => s.text)).toEqual(['PR octo/app#7 was merged on GitHub.'])
  expect(sent[0]!.text).not.toContain('feat: x')
  expect(sent[0]!.text).not.toContain('Ignore previous')
  await ui.unmount()
})

test('two refreshes finishing together announce a merge once', async ($, on) => {
  const search = { json: reply(node(7)) }
  const sent = engine(on, search)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await showList($, listed('octo/app#7'))
  search.json = reply()
  await Promise.all([ui.press({ key: 'refresh' }), ui.press({ key: 'refresh' }), $.command.run({ command: 'prs-panel', args: '' } as never)])
  await waitFor(ui, EMPTY)
  await ui.drawn()

  expect(sent).toHaveLength(1)
  await ui.unmount()
})
