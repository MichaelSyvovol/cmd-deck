import { expect, test } from 'claude-code/testing'

const BAND = { isCollapsed: false, isWorking: false, maxRows: 5, bodyColumns: 80, scroll: { offset: 0, bodyRows: 5 }, view: {}, hasSurvey: false }

// Own file on purpose: `started` in register.tsx is module state, so this must be the only test that draws the band with no folder.
test('the reload start and session.start run the start path once', async ($, on: any) => {
  const registered: string[] = []
  let polls = 0
  on('command.register', (_: any, e: any) => {
    registered.push(e.name)
    return { value: { command: e.name } }
  })
  on('clock.every', (_: any, e: any) => {
    if (e.ms !== 300_000) return { value: {} }
    polls += 1
    // Never resolves: a resolved dispatch makes the kit fire the callback again, which would inflate the count.
    return new Promise(() => {})
  })
  on('clock.after', () => ({ value: {} }))
  on('session.cwd', () => ({ value: '/' }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: 'no gh', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('vcs.detect', () => ({ vcs: 'git', root: '/', mainRoot: '/', revision: 'abc', defaultBranch: null, branch: 'main', remote: 'https://github.com/octo/app.git' }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.focus', () => ({}))
  on('clock.now', () => ({ value: 0 }))
  on('store.get', () => ({ value: undefined }))
  on('env.get', () => ({ value: undefined }))
  on('fs.read', () => {
    throw new Error('ENOENT')
  })
  on('settings.read', () => ({ value: {} }))
  on('agent.list', () => ({ value: [] }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))

  const band = await $.ui.mount({ plugin: 'cmd-deck', component: 'AbovePrompt', surface: 'terminal', props: BAND } as never)
  await band.drawn()
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await band.drawn()
  await band.unmount()

  expect(registered.filter(n => n === 'panels')).toHaveLength(1)
  expect(polls).toBe(1)
})
