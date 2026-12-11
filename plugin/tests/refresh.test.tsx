import { expect, test } from 'claude-code/testing'

const ok = (stdout: string, exitCode = 0) => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
const node = (contexts: unknown[], state = 'FAILURE') => ({
  number: 7, title: 'feat: add thing', url: 'https://github.com/octo/app/pull/7', isDraft: false,
  mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: null, author: { login: 'octo' },
  repository: { nameWithOwner: 'octo/app', squashMergeAllowed: true, viewerDefaultMergeMethod: 'MERGE' },
  commits: { nodes: [{ commit: { statusCheckRollup: { state, contexts: { nodes: contexts } } } }] },
  reviewThreads: { nodes: [] },
})
const reply = (...nodes: unknown[]) => JSON.stringify({ data: { prs: { nodes }, issues: { issueCount: 0, nodes: [] } } })
const RED = reply(node([{ __typename: 'CheckRun', id: 'CR_1', name: 'test', conclusion: 'FAILURE' }]))
const GREEN = reply(node([{ __typename: 'CheckRun', id: 'CR_2', name: 'test', conclusion: 'SUCCESS' }], 'SUCCESS'))
const BILLING = JSON.stringify({ data: { nodes: [{ id: 'CR_1', annotations: { nodes: [{ message: 'The job was not started because recent account payments have failed' }] } }] } })

const PANE = {
  plugin: 'cmd-deck', component: 'Pane', requestId: 'cmd-deck', surface: 'terminal',
  props: { title: 'cmd-deck', isFocused: true, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

type On = (event: any, hook: (...a: any[]) => unknown) => unknown

// `gh` stub: counts main and notes calls; `release` holds the main answer back until a test lets it go.
const engine = (on: On, main: string, notes: { out: string; exit: number }, gate?: { open: () => void; wait: Promise<void> }) => {
  const calls = { main: 0, notes: [] as string[][] }
  on('process.run', async (_, e) => {
    const argv = [...(e as { argv: readonly string[] }).argv]
    if (argv[2] === 'user') return ok('octo\n')
    if (argv[1] === 'api' && argv.some(a => a.startsWith('ids[]='))) {
      calls.notes.push(argv)
      return ok(notes.out, notes.exit)
    }
    if (argv[1] === 'api') {
      calls.main += 1
      if (gate) await gate.wait
      return ok(main)
    }
    return ok('')
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.now', () => ({ value: 0 }))
  on('command.register', () => ({ value: { command: 'x' } }))
  on('ui.focus', () => ({}))
  on('vcs.detect', () => ({ vcs: 'git', root: '/', mainRoot: '/', revision: 'abc', defaultBranch: null, branch: 'main', remote: 'https://github.com/octo/app.git' }))
  on('clock.after', () => ({ value: {} }))
  on('clock.every', () => ({ value: {} }))
  on('store.get', () => ({ value: undefined }))
  on('env.get', () => ({ value: undefined }))
  on('fs.read', () => {
    throw new Error('ENOENT')
  })
  on('settings.read', () => ({ value: {} }))
  return calls
}

const waitFor = async (ui: any, shows: object) => {
  let found = await ui.find(shows)
  for (let i = 0; !found && i < 20; i++) {
    await ui.drawn()
    found = await ui.find(shows)
  }
  expect(found).toBeTruthy()
}

const show = async ($: any, shows: object) => {
  await $.command.run({ command: 'prs-panel', args: '' } as never)
  const ui = await $.ui.mount(PANE as never)
  await waitFor(ui, shows)
  return ui
}

test('two refreshes at once run gh once', async ($, on) => {
  let open = () => {}
  const wait = new Promise<void>(r => { open = r })
  const calls = engine(on, GREEN, { out: '', exit: 0 }, { open, wait })
  const first = $.command.run({ command: 'prs-panel', args: '' } as never)
  const second = $.command.run({ command: 'prs-panel', args: '' } as never)
  await $.ui.mount(PANE as never).then((u: any) => u.drawn().then(() => u.unmount()))
  open()
  await Promise.all([first, second])
  expect(calls.main).toBe(1)
})

test('a red check fetches its notes once', async ($, on) => {
  const calls = engine(on, RED, { out: BILLING, exit: 0 })
  const ui = await show($, { type: 'Text', text: /⊘ CI not run/ })
  expect(calls.notes).toHaveLength(1)
  expect(calls.notes[0]).toContain('ids[]=CR_1')
  await ui.unmount()
})

test('a green list makes no notes call', async ($, on) => {
  const calls = engine(on, GREEN, { out: '', exit: 0 })
  const ui = await show($, { key: 'merge:octo/app#7' })
  expect(calls.main).toBe(1)
  expect(calls.notes).toHaveLength(0)
  await ui.unmount()
})

test('a failed notes call still refreshes', async ($, on) => {
  const calls = engine(on, RED, { out: '', exit: 1 })
  const ui = await show($, { type: 'Text', text: /✗ CI/ })
  expect(calls.notes).toHaveLength(1)
  await ui.unmount()
})
