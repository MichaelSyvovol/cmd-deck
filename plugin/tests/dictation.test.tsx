import { expect, test } from 'claude-code/testing'

import { dictationKey } from '../hooks/dictation'

const BAND = { isCollapsed: false, isWorking: false, maxRows: 5, bodyColumns: 80, scroll: { offset: 0, bodyRows: 5 }, view: {}, hasSurvey: false }
const HOME = 'D:/home/.claude'
const FILE = `${HOME}/settings.json`
const ALT_S = { component: 'Prompt', requestId: 'site:prompt', key: 's', meta: true } as const

// Stands for the engine: a settings file, a language setting and the toast log.
// `env` replaces the default environment (CLAUDE_CONFIG_DIR only) with the names given.
const engine = (on: any, o: { text?: string; version?: number; missing?: boolean; write?: () => unknown; language?: unknown; readThrows?: boolean; noHome?: boolean; env?: Record<string, string> } = {}) => {
  let opened = 0
  const writes: { path: string; text: string; ifVersion: unknown }[] = []
  const toasts: string[] = []
  on('command.register', () => ({ value: { command: 'x' } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('ui.focus', () => ({}))
  on('ui.open', () => {
    opened += 1
    return { value: { isPlaced: true } }
  })
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('clock.after', () => ({ value: {} }))
  on('clock.every', () => ({ value: {} }))
  on('clock.now', () => ({ value: 0 }))
  on('store.get', () => ({ value: undefined }))
  on('agent.list', () => ({ value: [] }))
  on('vcs.detect', () => ({ vcs: 'git', root: '/', mainRoot: null, branch: 'main', revision: null, defaultBranch: null, remote: null }))
  on('env.get', (_: unknown, e: { name: string }) => ({
    value: o.env ? o.env[e.name] : e.name === 'CLAUDE_CONFIG_DIR' && !o.noHome ? HOME : undefined,
  }))
  on('settings.read', (_: unknown, e: any) => {
    if (o.readThrows && e.source === undefined) throw new Error('settings unreadable')
    return { value: o.language === undefined ? {} : { language: o.language } }
  })
  on('fs.stat', () => {
    if (o.missing) throw new Error('ENOENT')
    return { value: { version: o.version ?? 1 } }
  })
  on('fs.read', (_: unknown, e: { path: string }) => {
    if (String(e.path).replace(/\\/g, '/') === FILE && !o.missing) return { value: o.text ?? '{}\n' }
    throw new Error('ENOENT')
  })
  on('fs.write', (_: unknown, e: any) => {
    writes.push({ path: String(e.path).replace(/\\/g, '/'), text: e.text, ifVersion: e.ifVersion })
    return o.write ? o.write() : { value: { isSet: true, version: (o.version ?? 0) + 1 } }
  })
  on('ui.toast', (_: unknown, e: { text: string }) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  return { writes, toasts, opened: () => opened }
}

const start = async ($: any) => {
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const band = await $.ui.mount({ plugin: 'cmd-deck', component: 'AbovePrompt', surface: 'terminal', props: BAND } as never)
  await band.drawn()
  return band
}

test('pressing 🎙 EN writes Ukrainian and shows UA', async ($, on) => {
  const { writes, toasts } = engine(on, { text: '{\n  "a": 1\n}\n', version: 7 })
  const band = await start($)
  expect(await band.find({ key: 'place:dictation', text: /🎙 EN/ })).toBeTruthy()
  await band.press({ key: 'place:dictation' })
  expect(writes).toHaveLength(1)
  expect(writes[0]!.path).toBe(FILE)
  expect(writes[0]!.ifVersion).toBe(7)
  expect(writes[0]!.text).toContain('"language": "Ukrainian"')
  expect(toasts).toContain('Dictation: Ukrainian')
  expect(await band.find({ key: 'place:dictation', text: /🎙 UA/ })).toBeTruthy()
  await band.unmount()
})

test('pressing 🎙 UA removes the key', async ($, on) => {
  const { writes, toasts } = engine(on, { text: '{\n  "a": 1,\n  "language": "Ukrainian"\n}\n', language: 'Ukrainian' })
  const band = await start($)
  expect(await band.find({ key: 'place:dictation', text: /🎙 UA/ })).toBeTruthy()
  await band.press({ key: 'place:dictation' })
  expect(writes).toHaveLength(1)
  expect(writes[0]!.text).not.toContain('language')
  expect(toasts).toContain('Dictation: English')
  expect(await band.find({ key: 'place:dictation', text: /🎙 EN/ })).toBeTruthy()
  await band.unmount()
})

test('a missing settings file is created', async ($, on) => {
  const { writes } = engine(on, { missing: true })
  const band = await start($)
  await band.press({ key: 'place:dictation' })
  expect(writes).toHaveLength(1)
  expect(writes[0]!.ifVersion).toBe(0)
  expect(writes[0]!.text).toBe('{\n  "language": "Ukrainian"\n}\n')
  await band.unmount()
})

test('a file changed meanwhile is not overwritten', async ($, on) => {
  const { toasts } = engine(on, { write: () => ({ value: { isSet: false, version: 8 } }) })
  const band = await start($)
  await band.press({ key: 'place:dictation' })
  expect(toasts.some(t => t.startsWith("Couldn't switch dictation:"))).toBe(true)
  expect(await band.find({ key: 'place:dictation', text: /🎙 EN/ })).toBeTruthy()
  await band.unmount()
})

test('a broken settings file is not written', async ($, on) => {
  const { writes, toasts } = engine(on, { text: '{ broken' })
  const band = await start($)
  await band.press({ key: 'place:dictation' })
  expect(writes).toHaveLength(0)
  expect(toasts.some(t => /not a JSON object/.test(t))).toBe(true)
  await band.unmount()
})

// macOS and Linux: no CLAUDE_CONFIG_DIR and no USERPROFILE, so the folder is .claude in HOME.
test('without CLAUDE_CONFIG_DIR or USERPROFILE the settings file is found in HOME', async ($, on) => {
  const { writes, toasts } = engine(on, { env: { HOME: 'D:/home' } })
  const band = await start($)
  await band.press({ key: 'place:dictation' })
  expect(writes).toHaveLength(1)
  expect(writes[0]!.path).toBe(FILE)
  expect(toasts).toContain('Dictation: Ukrainian')
  await band.unmount()
})

test('USERPROFILE comes before HOME', async ($, on) => {
  const { writes } = engine(on, { env: { USERPROFILE: 'D:/home', HOME: 'D:/elsewhere' } })
  const band = await start($)
  await band.press({ key: 'place:dictation' })
  expect(writes).toHaveLength(1)
  expect(writes[0]!.path).toBe(FILE)
  await band.unmount()
})

test('without a Claude config folder nothing is written', async ($, on) => {
  const { writes, toasts } = engine(on, { noHome: true })
  const band = await start($)
  await band.press({ key: 'place:dictation' })
  expect(writes).toHaveLength(0)
  expect(toasts.some(t => t.startsWith("Couldn't switch dictation:"))).toBe(true)
  await band.unmount()
})

test('an existing but empty settings file is not overwritten', async ($, on) => {
  const { writes, toasts } = engine(on, { text: '  \n', version: 3 })
  const band = await start($)
  await band.press({ key: 'place:dictation' })
  expect(writes).toHaveLength(0)
  expect(toasts.some(t => t.startsWith("Couldn't switch dictation:"))).toBe(true)
  await band.unmount()
})

test('a failing language read leaves the button hidden and the start path going', async ($, on) => {
  const { opened } = engine(on, { readThrows: true })
  const band = await start($)
  expect(opened()).toBe(1)
  expect(await band.find({ key: 'place:deck' })).toBeTruthy()
  expect(await band.find({ key: 'place:dictation' })).toBeUndefined()
  await band.unmount()
})

// No way found to raise ui.key from the kit: the engine `$` has no ui.key call (checked at runtime and in the testing types), so the
// on('ui.key', { component: 'Prompt' }) registration in register.tsx is covered by no test; only dictationKey is.
// The kit cannot raise ui.key and its $ is not the hook's $, so the handler is called with a spy for the toggle.
test('Alt+S at the prompt toggles and takes the key', async () => {
  let toggled = 0
  // A toggle that never settles: the key is still taken at once.
  const out = await dictationKey(() => {
    toggled += 1
    return new Promise(() => {})
  }, ALT_S, async () => 'passed')
  expect(toggled).toBe(1)
  expect(out).toEqual({})
})

test('plain s and Ctrl+Alt+S pass through', async () => {
  let toggled = 0
  const toggle = async () => void (toggled += 1)
  const next = async () => 'passed'
  expect(await dictationKey(toggle, { key: 's' }, next)).toBe('passed')
  expect(await dictationKey(toggle, { ...ALT_S, ctrl: true }, next)).toBe('passed')
  expect(toggled).toBe(0)
})
