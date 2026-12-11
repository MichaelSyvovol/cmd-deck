import { expect, test } from 'claude-code/testing'

import { bar, chipOf, detectTest, median, parseOutcome } from '../hooks/tests-run'

const BAND = { isCollapsed: false, isWorking: false, maxRows: 5, bodyColumns: 80, scroll: { offset: 0, bodyRows: 5 }, view: {}, hasSurvey: false }

test('detectTest finds a test command at the start of any segment', () => {
  expect(detectTest('cd x && pytest -q | tail -3')).toBe('pytest')
  expect(detectTest('FOO=1 python -m pytest tests')).toBe('pytest')
  expect(detectTest('python C:/Users/me/.claude/hooks/linux_test.py run --all')).toBe('linux gate')
  expect(detectTest('claude plugin test plugin')).toBe('plugin test')
  expect(detectTest('npm run test')).toBe('npm test')
  expect(detectTest('grep pytest notes.md')).toBeUndefined()
  expect(detectTest('git commit -m "fix pytest"')).toBeUndefined()
})

test('parseOutcome reads each tool summary', () => {
  expect(parseOutcome('pytest', '=== 2 failed, 20 passed in 3.1s ===', true)).toEqual({ outcome: 'failed', summary: '2 failed' })
  expect(parseOutcome('pytest', '22 passed in 1.2s', false)).toEqual({ outcome: 'passed', summary: '22 passed' })
  expect(parseOutcome('plugin test', ' 19 pass\n 0 fail', false)).toEqual({ outcome: 'passed', summary: '19 passed' })
  expect(parseOutcome('plugin test', ' 18 pass\n 1 fail', true)).toEqual({ outcome: 'failed', summary: '1 failed' })
  expect(parseOutcome('linux gate', 'Linux tests PASSED for tree abc', false)).toEqual({ outcome: 'passed', summary: 'passed' })
  expect(parseOutcome('linux gate', 'Linux tests FAILED (exit 1) for tree abc', true)).toEqual({ outcome: 'failed', summary: 'failed' })
  expect(parseOutcome('npm test', ' Test Files  1 failed | 1 passed (2)\n      Tests  1 failed | 9 passed (10)', true)).toEqual({ outcome: 'failed', summary: '1 failed' })
  expect(parseOutcome('npm test', 'Tests:       12 passed, 12 total', false)).toEqual({ outcome: 'passed', summary: '12 passed' })
  expect(parseOutcome('pytest', '=== 1 failed in 1s ===\nrerun\n=== 5 passed in 2s ===', false)).toEqual({ outcome: 'passed', summary: '5 passed' })
  expect(parseOutcome('linux gate', 'Linux tests FAILED (exit 1)\nLinux tests PASSED for tree abc', false)).toEqual({ outcome: 'passed', summary: 'passed' })
  expect(parseOutcome('npm test', 'whatever', true).outcome).toBe('failed')
  expect(parseOutcome('npm test', 'whatever', false).outcome).toBe('unknown')
})

test('median and bar', () => {
  expect(median([30, 50, 40])).toBe(40)
  expect(median([])).toBeUndefined()
  expect(bar(20_000, 40_000, 8)).toBe('▰▰▰▰▱▱▱▱')
  expect(bar(90_000, 40_000, 8)).toBe('▰▰▰▰▰▰▰▱')
})

const engine = (on: (event: any, hook: (...a: any[]) => unknown) => unknown, answer: unknown | ((e: { command: string }) => unknown), clock: { now: number }, root: string | null = '/r/app') => {
  const kv = new Map<string, unknown>()
  on('vcs.detect', () => (root ? { vcs: 'git', root, mainRoot: null, branch: null, revision: null, defaultBranch: null, remote: null } : null))
  on('clock.after', () => ({ value: {} }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('command.register', () => ({ value: { command: 'x' } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('clock.now', () => ({ value: clock.now }))
  on('clock.every', () => ({ value: {} }) as never)
  on('store.get', (_: unknown, e: { key: string }) => ({ value: kv.get(e.key) }))
  on('store.set', (_: unknown, e: { key: string; value: unknown }) => {
    kv.set(e.key, e.value)
    return { value: undefined }
  })
  on('tool.call', (_: unknown, e: unknown) => {
    clock.now = 38_000
    return typeof answer === 'function' ? answer(e) : answer
  })
  return kv
}

const start = ($: any, cwd: string) => $.session.start({ cwd, surface: 'terminal', isInteractive: true } as never)

const chip = async ($: any, re: RegExp) => {
  const band = await $.ui.mount({ plugin: 'cmd-deck', component: 'AbovePrompt', surface: 'terminal', props: BAND } as never)
  await band.drawn()
  const found = await band.find({ type: 'Text', text: re })
  await band.unmount()
  return found
}

test('a run shows running, then its result, and learns its duration', async ($, on) => {
  const clock = { now: 0 }
  const kv = engine(on, { result: { stdout: '3 passed in 0.1s', stderr: '', interrupted: false } }, clock)
  await start($, '/r/app')
  await $.tool.call({ tool: 'Bash', command: 'pytest -q' } as never)
  expect(await chip($, /✓ pytest 3 passed · 38s/)).toBeTruthy()
  expect(kv.get('est:/r/app|pytest')).toEqual([38_000])

  clock.now = 0
  await $.tool.call({ tool: 'Bash', command: 'pytest -q' } as never)
  expect(kv.get('est:/r/app|pytest')).toEqual([38_000, 38_000])
})

test('a running chip ticks elapsed time against the estimate', () => {
  expect(chipOf({ label: 'pytest', startedAt: 0, outcome: 'running', estimateMs: 38_000 }, 19_000).text).toBe('⧗ pytest 19s / ~38s ▰▰▰▰▱▱▱▱')
  expect(chipOf({ label: 'pytest', startedAt: 0, outcome: 'running' }, 5_000).text).toBe('⧗ pytest 5s')
})

test('a denied or interrupted run', async ($, on) => {
  const clock = { now: 0 }
  engine(on, { deny: 'no' }, clock)
  await $.tool.call({ tool: 'Bash', command: 'pytest -q' } as never)
  expect(await chip($, /pytest/)).toBeFalsy()
})

test('an interrupted run says so', async ($, on) => {
  engine(on, { result: { stdout: '', stderr: '', interrupted: true } }, { now: 0 })
  await $.tool.call({ tool: 'PowerShell', command: 'pytest -q' } as never)
  expect(await chip($, /pytest interrupted/)).toBeTruthy()
})

test('an interrupted run stores no duration', async ($, on) => {
  const kv = engine(on, { result: { stdout: '', stderr: '', interrupted: true } }, { now: 0 })
  kv.set('est:/r/app|pytest', [38_000])
  await start($, '/r/app')
  await $.tool.call({ tool: 'Bash', command: 'pytest -q' } as never)
  expect(kv.get('est:/r/app|pytest')).toEqual([38_000])
})

test('a backgrounded run', async ($, on) => {
  const kv = engine(on, { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b1' } }, { now: 0 })
  await $.tool.call({ tool: 'Bash', command: 'pytest -q' } as never)
  expect(await chip($, /pytest → background/)).toBeTruthy()
  expect(kv.size).toBe(0)
})

test('outside a git repo the estimate keys on the cwd', async ($, on) => {
  const kv = engine(on, { result: { stdout: '3 passed in 0.1s', stderr: '', interrupted: false } }, { now: 0 }, null)
  await start($, '/work/solo')
  await $.tool.call({ tool: 'Bash', command: 'pytest -q' } as never)
  expect([...kv.keys()].some(k => k.startsWith('est:/work/solo|'))).toBe(true)
})

test('a throw inside the call leaves no running chip', async ($, on) => {
  engine(on, () => {
    throw new Error('boom')
  }, { now: 0 })
  await start($, '/r/app')
  await $.tool.call({ tool: 'Bash', command: 'pytest -q' } as never).catch(() => undefined)
  expect(await chip($, /⧗ pytest/)).toBeFalsy()
  expect(await chip($, /• pytest done/)).toBeTruthy()
})

test('overlapping runs: an older run ending later does not overwrite the newer chip', async ($, on) => {
  const gates = new Map<string, () => void>()
  const out = { result: { stdout: ' 1 pass\n 0 fail', stderr: '', interrupted: false } }
  engine(on, (e: { command: string }) => new Promise(done => gates.set(e.command, () => done(out))), { now: 0 })
  await start($, '/r/app')
  const until = async (cmd: string) => {
    for (let i = 0; i < 5000 && !gates.has(cmd); i++) await Promise.resolve()
    expect(gates.has(cmd)).toBe(true)
  }
  const drive = async () => {
    await until('pytest -q')
    await until('claude plugin test plugin')
    // The newer run ends first; the older one must not overwrite its chip.
    gates.get('claude plugin test plugin')?.()
    for (let i = 0; i < 200; i++) await Promise.resolve()
    gates.get('pytest -q')?.()
  }
  await Promise.all([
    $.tool.call({ tool: 'Bash', command: 'pytest -q' } as never),
    $.tool.call({ tool: 'Bash', command: 'claude plugin test plugin' } as never),
    drive(),
  ])
  expect(await chip($, /plugin test 1 passed/)).toBeTruthy()
})
