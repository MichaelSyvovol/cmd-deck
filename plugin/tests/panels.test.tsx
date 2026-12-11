import { expect, test } from 'claude-code/testing'

import { branchUrl } from '../hooks/logic'

const ok = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
const prReply = JSON.stringify({
  data: { issues: { issueCount: 0, nodes: [] }, prs: { nodes: [{
    number: 3, title: 'fix: invented', url: 'https://github.com/octo/app/pull/3', isDraft: false,
    mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: null, author: { login: 'octo' },
    repository: { nameWithOwner: 'octo/app', squashMergeAllowed: true, viewerDefaultMergeMethod: 'MERGE' },
    commits: { nodes: [] },
  }] } },
})

const PANE = {
  plugin: 'cmd-deck',
  component: 'Pane',
  requestId: 'cmd-deck',
  props: { title: 'cmd-deck', isFocused: true, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

const BAND = { isCollapsed: false, isWorking: false, maxRows: 5, bodyColumns: 80, scroll: { offset: 0, bodyRows: 5 }, view: {} }

// Stands for the engine: gh answers with one invented PR; ui.open records which pane opened.
const engine = (on: (event: any, hook: (...a: any[]) => unknown) => unknown, opened: unknown[] = []) => {
  on('process.run', (_, e) => ((e as { argv: readonly string[] }).argv[2] === 'user' ? ok('octo\n') : ok(prReply)))
  on('ui.open', (_, e) => {
    opened.push((e as { id: string }).id)
    return { value: { isPlaced: true } }
  })
  on('ui.toast', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 0 }))
}

test('branchUrl links GitHub remotes in https and ssh form, nothing else', () => {
  expect(branchUrl('https://github.com/octo/app.git', 'feat/x')).toBe('https://github.com/octo/app/tree/feat/x')
  expect(branchUrl('git@github.com:octo/app.git', 'fix#1')).toBe('https://github.com/octo/app/tree/fix%231')
  expect(branchUrl('https://gitlab.com/octo/app.git', 'main')).toBeUndefined()
  expect(branchUrl(undefined, 'main')).toBeUndefined()
})

test('the tab bar switches the pane between hooks and pull requests', async ($, on) => {
  engine(on)
  await $.command.run({ command: 'panels', args: '' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /▸ 1 Hooks/ })).toBeTruthy()

  await ui.press({ key: 'tab:prs' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /▸ 2 PRs/ })).toBeTruthy()
  expect(await ui.find({ key: 'refresh' })).toBeTruthy()

  await ui.press({ key: 'tab:hooks' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /▸ 1 Hooks/ })).toBeTruthy()
  await ui.unmount()
})

test('the band chips open the pane on their tab', async ($, on) => {
  const opened: unknown[] = []
  engine(on, opened)
  await $.command.run({ command: 'prs-panel', args: '' } as never)

  const band = await $.ui.mount({ plugin: 'cmd-deck', component: 'AbovePrompt', surface: 'terminal', props: { ...BAND, hasSurvey: false } } as never)
  await band.drawn()
  expect(await band.find({ key: 'open:prs' })).toBeTruthy()

  await band.press({ key: 'open:hooks' })
  await band.unmount()
  expect(opened.at(-1)).toBe('cmd-deck')

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /▸ 1 Hooks/ })).toBeTruthy()
  await ui.unmount()
})

const rdy = (over: Record<string, unknown> = {}) => JSON.stringify({
  data: { issues: { issueCount: 0, nodes: [] }, prs: { nodes: [{
    number: 3, title: 'fix: invented', url: 'https://github.com/octo/app/pull/3', isDraft: false,
    mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: null, author: { login: 'octo' },
    repository: { nameWithOwner: 'octo/app', squashMergeAllowed: true, viewerDefaultMergeMethod: 'MERGE' },
    commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS', contexts: { nodes: [] } } } }] },
    ...over,
  }] } },
})

const ghAnswers = (on: (event: any, hook: (...a: any[]) => unknown) => unknown, json: string) => {
  on('process.run', (_, e) => ((e as { argv: readonly string[] }).argv[2] === 'user' ? ok('octo\n') : ok(json)))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 0 }))
}

test('a ready PR shows a ready badge and the band counts it', async ($, on) => {
  ghAnswers(on, rdy())
  await $.command.run({ command: 'prs-panel', args: '' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /^ · ready$/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /PRs 1 · 1 ready/ })).toBeTruthy()
  await ui.unmount()

  const band = await $.ui.mount({ plugin: 'cmd-deck', component: 'AbovePrompt', surface: 'terminal', props: { ...BAND, hasSurvey: false } } as never)
  await band.drawn()
  expect(await band.find({ type: 'Text', text: /PRs 1 \(1 ready\)/ })).toBeTruthy()
  await band.unmount()
})

test('a red CI badge names the first failing check and the rest as +n', async ($, on) => {
  const failing = { commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE', contexts: { nodes: [
    { __typename: 'CheckRun', name: 'test (ubuntu)', conclusion: 'FAILURE' },
    { __typename: 'CheckRun', name: 'e2e', conclusion: 'FAILURE' },
  ] } } } }] } }
  ghAnswers(on, rdy(failing))
  await $.command.run({ command: 'prs-panel', args: '' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /✗ CI test \(ubuntu\) \+1/ })).toBeTruthy()
  await ui.unmount()
})

const startEngine = (on: (event: any, hook: (...a: any[]) => unknown) => unknown, json: string) => {
  ghAnswers(on, json)
  on('command.register', () => ({ value: { command: 'x' } }))
  on('ui.focus', () => ({}))
  on('vcs.detect', () => null)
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
}

test('session start opens on PRs only when a PR is ready', async ($, on) => {
  startEngine(on, rdy({ mergeable: 'CONFLICTING' }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const quiet = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await quiet.drawn()
  expect(await quiet.find({ type: 'Text', text: /▸ 1 Hooks/ })).toBeTruthy()
  await quiet.unmount()
})

test('session start opens on PRs when a PR is ready', async ($, on) => {
  startEngine(on, rdy())
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /▸ 2 PRs/ })).toBeTruthy()
  await ui.unmount()
})

test('the band yields to a survey', async ($, on) => {
  engine(on)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.command.run({ command: 'prs-panel', args: '' } as never)

  const band = await $.ui.mount({ plugin: 'cmd-deck', component: 'AbovePrompt', surface: 'terminal', props: { ...BAND, hasSurvey: true } } as never)
  await band.drawn()
  expect(await band.find({ key: 'open:prs' })).toBeUndefined()
  await band.unmount()
})
