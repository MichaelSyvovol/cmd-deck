import { expect, test } from 'claude-code/testing'

import { flatten, hash, keepPluginHooks, mergeLayers, scriptPaths, shippedFor } from '../hooks/logic'
import { SHIPPED as shipped } from '../hooks/descriptions'

const userHooks = {
  PreToolUse: [{ matcher: 'Skill', hooks: [{ type: 'command', command: 'a' }, { type: 'command', command: 'b' }] }],
  Stop: [{ hooks: [{ type: 'command', command: 'c' }] }],
}
const layers = [
  { source: 'user', settings: { hooks: userHooks } },
  { source: 'policy', settings: { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'managed' }] }] } } },
]

test('switched-off settings hooks leave the merge, policy hooks stay', () => {
  const merged = mergeLayers(layers, ['user|PreToolUse|Skill|a', 'user|Stop||c', 'policy|Stop||managed'])

  expect(merged).toEqual({
    PreToolUse: [{ matcher: 'Skill', hooks: [{ type: 'command', command: 'b' }] }],
    Stop: [{ hooks: [{ type: 'command', command: 'managed' }] }],
  })
})

test('with nothing switched off every hook stays', () => {
  expect(mergeLayers(layers, [])).toEqual({ ...userHooks, Stop: [...userHooks.Stop, layers[1]!.settings.hooks.Stop[0]] })
})

test('flatten gives ids that the filters understand', () => {
  const rows = flatten('user', userHooks)

  expect(rows.map(r => r.id)).toEqual(['user|PreToolUse|Skill|a', 'user|PreToolUse|Skill|b', 'user|Stop||c'])
  expect(rows.every(r => r.isLive && !r.isLocked)).toBe(true)
  expect(flatten('plugin:career-hunter', userHooks).every(r => r.isLocked && !r.isLive)).toBe(true)
})

test('one command under one event and matcher is one row, even when only an `if` differs', () => {
  const sg = { PostToolUse: [{ matcher: 'Bash', hooks: [{ command: 'x', if: 'Bash(git*commit*)' }, { command: 'x', if: 'Bash(git*push*)' }] }] }

  expect(flatten('plugin:security-guidance', sg, '/r')).toHaveLength(1)
})

test('script paths resolve against the plugin root, absolute ones stay', () => {
  expect(scriptPaths('bash "${CLAUDE_PLUGIN_ROOT}/hooks/sg-python.sh" "${CLAUDE_PLUGIN_ROOT}/hooks/x.py"', 'C:/p')).toEqual([
    'C:/p/hooks/sg-python.sh',
    'C:/p/hooks/x.py',
  ])
  expect(scriptPaths('python "C:/Users/me/hooks/skill-priority.py"')).toEqual(['C:/Users/me/hooks/skill-priority.py'])
  expect(scriptPaths(`node -e "require(join(process.env.CLAUDE_PLUGIN_ROOT, 'hooks/ponytail-activate.js'))"`, 'C:/p')).toEqual([
    'C:/p/hooks/ponytail-activate.js',
  ])
})

test('the fingerprint changes when the script changes', () => {
  expect(hash('a\nscript v1')).toBe(hash('a\nscript v1'))
  expect(hash('a\nscript v1')).not.toBe(hash('a\nscript v2'))
})

test('hand-written descriptions match rows by source, event, matcher and command', () => {
  const row = (source: string, event: string, matcher: string | undefined, what: string) =>
    ({ id: '', source, event, matcher, what, isLive: false, isLocked: false })
  const cmd = 'bash "${CLAUDE_PLUGIN_ROOT}/hooks/sg-python.sh" "${CLAUDE_PLUGIN_ROOT}/hooks/security_reminder_hook.py"'

  expect(shippedFor(row('plugin:security-guidance', 'PostToolUse', 'Bash', cmd), shipped)).toMatch(/git commit/)
  expect(shippedFor(row('plugin:security-guidance', 'PostToolUse', 'Edit|Write|MultiEdit|NotebookEdit', cmd), shipped)).toMatch(/file edit/)
  expect(shippedFor(row('plugin:vercel', 'SessionStart', 'startup|resume|clear|compact', 'node "x/inject-claude-md.mjs" --part 2/2'), shipped)).toMatch(/part 2/)
  expect(shippedFor(row('plugin:unknown', 'Stop', undefined, 'x'), shipped)).toBeUndefined()
})

const PANE = {
  plugin: 'cmd-deck',
  component: 'Pane',
  requestId: 'cmd-deck',
  props: { title: 'Hooks', isFocused: true, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

test('after session start the pane draws rows, a locked row and the details box on every surface', async ($, on) => {
  // Each hook here stands for the engine.
  on('command.register', () => ({ value: { command: 'hooks-panel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.focus', () => ({}))
  on('vcs.detect', () => null)
  on('clock.after', () => ({ value: {} }) as never)
  on('clock.every', () => ({ value: {} }) as never)
  on('clock.now', () => ({ value: 0 }))
  on('store.get', () => ({ value: undefined }))
  on('env.get', () => ({ value: undefined }))
  on('fs.read', () => {
    throw new Error('ENOENT')
  })
  on('settings.read', (_, e) => {
    const src = (e as { source?: string }).source
    if (src === 'user') return { value: { hooks: userHooks } }
    if (src === 'local') return { value: { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ command: 'python gate.py' }] }] } } }
    return { value: {} }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const term = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await term.drawn()
  expect(await term.find({ type: 'Text', text: /Select a hook/ })).toBeTruthy()
  await $.ui.focus({ component: 'Pane', requestId: 'cmd-deck', element: 'user|PreToolUse|Skill|a', origin: { kind: 'person' } })
  await term.drawn()
  expect(await term.find({ type: 'Text', text: /before a tool call/ })).toBeTruthy()
  await term.unmount()

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.drawn()
    expect(await ui.find({ key: 'local|PreToolUse|Bash|python gate.py' })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /before a tool call/ })).toBeTruthy()
    await ui.unmount()
  }
})

test('on a narrow terminal /hooks-panel falls back to the full-window seat and says so', async ($, on) => {
  const asked: unknown[] = []
  on('ui.open', (_, e) => {
    asked.push((e as { placement?: string }).placement ?? 'dock')
    return { value: (e as { placement?: string }).placement === 'full' ? { isPlaced: true } : { isPlaced: false, reason: 'under 110 columns' } }
  })

  const out = await $.command.run({ command: 'hooks-panel', args: '' } as never)

  expect(asked).toEqual(['dock', 'full'])
  expect(out.text).toMatch(/full-window/)
})

test('plugin hooks: a switched-off one is dropped, career-hunter is never narrowed', () => {
  const list = [
    { event: 'Stop', command: 'x' },
    { event: 'Stop', command: 'y' },
  ]

  expect(keepPluginHooks('remember', list, ['plugin:remember|Stop||x'])).toEqual([{ event: 'Stop', command: 'y' }])
  expect(keepPluginHooks('career-hunter', list, ['plugin:career-hunter|Stop||x'])).toEqual(list)
})
