import { expect, test } from 'claude-code/testing'

const ok = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })

const issue = (n: number, status?: string) => ({
  number: n,
  title: `invented issue ${n}`,
  url: `https://github.com/octo/app/issues/${n}`,
  repository: { nameWithOwner: 'octo/app' },
  labels: { nodes: [{ name: 'bug' }, { name: 'ui' }] },
  projectItems: { nodes: status ? [{ fieldValueByName: { name: status } }] : [] },
})
const reply = (total: number, nodes: unknown[]) => JSON.stringify({ data: { prs: { nodes: [] }, issues: { issueCount: total, nodes } } })

const PANE = {
  plugin: 'cmd-deck',
  component: 'Pane',
  requestId: 'cmd-deck',
  props: { title: 'cmd-deck', isFocused: true, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const
const BAND = { isCollapsed: false, isWorking: false, maxRows: 5, bodyColumns: 80, scroll: { offset: 0, bodyRows: 5 }, view: {} }

const engine = (on: (event: any, hook: (...a: any[]) => unknown) => unknown, json: string, exitCode = 0) => {
  on('process.run', (_, e) => {
    if (exitCode !== 0) return { value: { exitCode, stdout: '', stderr: 'boom', isStdoutTruncated: false, isStderrTruncated: false } }
    return (e as { argv: readonly string[] }).argv[2] === 'user' ? ok('octo\n') : ok(json)
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 0 }))
}

test('/issues-panel lists issues grouped by project status, on every surface', async ($, on) => {
  engine(on, reply(2, [issue(4, 'Todo'), issue(5)]))
  await $.command.run({ command: 'issues-panel', args: '' } as never)

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface } as never)
    await ui.drawn()
    expect(await ui.find({ type: 'Text', text: /Todo/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /No project status/ })).toBeTruthy()
    expect(await ui.find({ type: 'Link', text: '#4 invented issue 4' })).toBeTruthy()
    expect(await ui.find({ type: 'Link', text: '#5 invented issue 5' })).toBeTruthy()
    await ui.unmount()
  }
})

test('past 50 issues the tab says so and links to GitHub', async ($, on) => {
  engine(on, reply(73, Array.from({ length: 50 }, (_, i) => issue(i + 1, 'Todo'))))
  await $.command.run({ command: 'issues-panel', args: '' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /showing 50 of 73/ })).toBeTruthy()
  const more = (await ui.find({ type: 'Link', text: 'more on GitHub' })) as { props: { href: string } } | undefined
  expect(more?.props.href.startsWith('https://github.com/issues?q=')).toBe(true)
  await ui.unmount()
})

test('the band shows an issues chip that opens the Issues tab', async ($, on) => {
  engine(on, reply(2, [issue(4, 'Todo'), issue(5)]))
  await $.command.run({ command: 'prs-panel', args: '' } as never)

  const band = await $.ui.mount({ plugin: 'cmd-deck', component: 'AbovePrompt', surface: 'terminal', props: { ...BAND, hasSurvey: false } } as never)
  await band.drawn()
  expect(await band.find({ key: 'open:issues' })).toBeTruthy()
  expect(await band.find({ type: 'Text', text: /◎ issues 2/ })).toBeTruthy()
  await band.press({ key: 'open:issues' })
  await band.unmount()

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /▸ 3 Issues/ })).toBeTruthy()
  await ui.unmount()
})

test('a gh failure shows on both GitHub tabs and as ! on both chips', async ($, on) => {
  engine(on, '', 1)
  await $.command.run({ command: 'issues-panel', args: '' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /GitHub:/ })).toBeTruthy()
  await ui.press({ key: 'tab:prs' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /GitHub:/ })).toBeTruthy()
  await ui.unmount()

  const band = await $.ui.mount({ plugin: 'cmd-deck', component: 'AbovePrompt', surface: 'terminal', props: { ...BAND, hasSurvey: false } } as never)
  await band.drawn()
  expect(await band.find({ type: 'Text', text: /PRs !/ })).toBeTruthy()
  expect(await band.find({ type: 'Text', text: /issues !/ })).toBeTruthy()
  await band.unmount()
})

test('past 50 issues the chip and the tab label show the total', async ($, on) => {
  engine(on, reply(73, Array.from({ length: 50 }, (_, i) => issue(i + 1, 'Todo'))))
  await $.command.run({ command: 'issues-panel', args: '' } as never)

  const band = await $.ui.mount({ plugin: 'cmd-deck', component: 'AbovePrompt', surface: 'terminal', props: { ...BAND, hasSurvey: false } } as never)
  await band.drawn()
  expect(await band.find({ type: 'Text', text: /◎ issues 73/ })).toBeTruthy()
  await band.unmount()

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /Issues 73/ })).toBeTruthy()
  await ui.unmount()
})
