import { expect, test } from 'claude-code/testing'

const STATUS = { columns: 140, maxRows: 1, isManaged: false, isWorking: false, text: '\x1b[35mOpus 5.5\x1b[0m · x' }
const BAND = { isCollapsed: false, isWorking: false, maxRows: 5, bodyColumns: 80, scroll: { offset: 0, bodyRows: 5 }, view: {}, hasSurvey: false }
const RATES = [{ kind: 'five_hour', percentUsed: 12 }, { kind: 'seven_day', percentUsed: 22 }]

// Stands for the engine: a git copy on branch feat/x, then one measurement.
const fill = async ($: any, on: any, remote: string = 'https://github.com/octo/app.git', run?: (e: any) => unknown, open?: (e: any) => unknown) => {
  on('vcs.detect', () => ({ vcs: 'git', root: 'D:/work/plugins/cmd-deck', mainRoot: null, branch: 'feat/x', revision: null, defaultBranch: null, remote }))
  baseEngine(on, [], run, open)
  await $.session.start({ cwd: 'D:/work/plugins/cmd-deck', surface: 'terminal', isInteractive: true })
  await $.session.measure({ startedAt: 0, context: { percent: 30 }, rateLimits: RATES, cost: { usd: 9.41 }, changed: ['context'] } as never)
}

const mountStatus = async ($: any, columns: number) =>
  $.ui.mount({ plugin: 'cmd-deck', component: 'StatusLine', surface: 'terminal', props: { ...STATUS, columns } } as never)

const mountBand = async ($: any) => {
  const band = await $.ui.mount({ plugin: 'cmd-deck', component: 'AbovePrompt', surface: 'terminal', props: BAND } as never)
  await band.drawn()
  return band
}

const ran = { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false }

const baseEngine = (on: any, registered: string[] = [], run: (e: any) => unknown = () => ({ value: ran }), open: (e: any) => unknown = () => ({ value: { isPlaced: true } })) => {
  on('command.register', (_: unknown, e: { name: string }) => {
    registered.push(e.name)
    return { value: { command: 'x' } }
  })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('session.measure', () => ({ changed: ['context'] }))
  on('ui.focus', () => ({}))
  on('ui.open', (_: unknown, e: unknown) => open(e))
  on('process.run', (_: unknown, e: unknown) => run(e))
  on('clock.after', () => ({ value: {} }))
  on('clock.every', () => ({ value: {} }))
  on('clock.sleep', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 0 }))
  on('store.get', () => ({ value: undefined }))
  on('env.get', () => ({ value: undefined }))
  on('fs.read', () => {
    throw new Error('ENOENT')
  })
  on('settings.read', () => ({ value: {} }))
  on('agent.list', () => ({ value: [] }))
}

test('the status line is one row of numbers', async ($, on) => {
  await fill($, on)
  const ui = await mountStatus($, 140)
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /◆ .* │ ctx ▰+▱* 30% │ \$9\.41 est │ 5h ▰+▱* 12% │ 7d ▰+▱* 22%/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /cmd-deck|main|feat/ })).toBeUndefined()
  expect(await ui.find({ type: 'Link' })).toBeUndefined()
  await ui.unmount()
})

test('a narrow status line drops the bars, not the values', async ($, on) => {
  await fill($, on)
  const ui = await mountStatus($, 80)
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /[▰▱]/ })).toBeUndefined()
  for (const t of [/30%/, /\$9\.41/, /12%/, /22%/]) expect(await ui.find({ type: 'Text', text: t })).toBeTruthy()
  await ui.unmount()
})

test("the band's first row opens the panels, the branch's PR and the repo", async ($, on) => {
  const argvs: unknown[] = []
  const opened: unknown[] = []
  await fill($, on, undefined, e => {
    if (e.argv[1] === 'browse' || e.argv[1] === 'pr') argvs.push(e.argv)
    return { value: ran }
  }, e => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  const band = await mountBand($)
  expect(await band.find({ key: 'place:deck', text: /▤ panels/ })).toBeTruthy()
  expect(await band.find({ key: 'place:branch', text: /⎇ feat\/x ↗/ })).toBeTruthy()
  expect(await band.find({ key: 'place:repo', text: /⌂ octo\/app ↗/ })).toBeTruthy()
  await band.press({ key: 'place:branch' })
  await band.press({ key: 'place:repo' })
  await band.press({ key: 'place:deck' })
  expect(argvs).toEqual([['gh', 'pr', 'view', 'feat/x', '-R', 'octo/app', '--web'], ['gh', 'browse', '-R', 'octo/app']])
  expect(opened.at(-1)).toBe('cmd-deck')
  await band.unmount()
})

test('a branch without a PR opens the branch page', async ($, on) => {
  const argvs: unknown[] = []
  await fill($, on, undefined, e => {
    if (e.argv[1] === 'browse' || e.argv[1] === 'pr') argvs.push(e.argv)
    return { value: e.argv[1] === 'pr' ? { ...ran, exitCode: 1, stderr: 'no pull requests found' } : ran }
  })
  const band = await mountBand($)
  await band.press({ key: 'place:branch' })
  expect(argvs).toEqual([['gh', 'pr', 'view', 'feat/x', '-R', 'octo/app', '--web'], ['gh', 'browse', '-R', 'octo/app', '-b', 'feat/x']])
  await band.unmount()
})

test('a failed browse shows a toast', async ($, on) => {
  const toasts: unknown[] = []
  on('ui.toast', (_, e) => {
    toasts.push(e)
    return { value: undefined }
  })
  await fill($, on, undefined, () => ({ value: { ...ran, exitCode: 1, stderr: 'not logged in\nmore' } }))
  const band = await mountBand($)
  await band.press({ key: 'place:repo' })
  expect(toasts.length).toBe(1)
  expect(JSON.stringify(toasts[0])).toContain("Couldn't open GitHub: not logged in")
  await band.unmount()
})

test('without a GitHub remote the branch is plain text', async ($, on) => {
  await fill($, on, 'https://gitlab.com/o/a.git')
  const band = await mountBand($)
  expect(await band.find({ key: 'place:branch' })).toBeUndefined()
  expect(await band.find({ key: 'place:repo' })).toBeUndefined()
  expect(await band.find({ type: 'Text', text: /⎇ feat\/x/ })).toBeTruthy()
  await band.unmount()
})

test('a session loaded by reload starts itself once', async ($, on) => {
  const registered: string[] = []
  on('session.cwd', () => ({ value: 'D:/x' }))
  on('vcs.detect', () => null)
  baseEngine(on, registered)
  const one = await mountBand($)
  const two = await mountBand($)
  for (let i = 0; i < 500; i++) await Promise.resolve()
  expect(registered.filter(n => n === 'panels').length).toBe(1)
  const three = await mountBand($)
  expect(await three.find({ key: 'place:deck' })).toBeTruthy()
  await three.unmount()
  await one.unmount()
  await two.unmount()
})
